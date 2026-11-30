/**
 * App-mode input formats. An app is TWO kinds of input:
 *
 *   specs/<app>/<app>.manifest.json        the MANIFEST — `app` + `backend` (data, roles,
 *                                           scopes, settings) + `frontend` (semantic UI)
 *   specs/<app>/workflows/*.workflow.json  the WORKFLOWS — behaviour (state machines,
 *                                           procedures, fragments, capabilities)
 *
 * plus optional demo data in `seed/`. Every file is validated by the zod
 * schemas below (`strictObject` — unknown keys are errors, never silently
 * dropped) and the same schemas are exported as JSON Schema for editors
 * (`tools/modctl/schema/app/*.v2.schema.json`, see `../commands/app.ts`).
 *
 * Structural validation lives here; everything that needs the whole spec
 * (references, expression typing, role/data access) lives in `./validate.ts`.
 * The human reference is `docs/app-spec/FORMAT.md`.
 */
import { z } from 'zod';
import { FONT_KEYS } from './fonts';
import { FRAME_IDS } from './views/chrome-lint';
import { HTML_TAGS, type ViewNode } from './views/types';
import { WIDGETS, type Prop as WidgetProp } from './views/widgets';

// ── shared vocabulary ──────────────────────────────────────────────────────────

const IDENT = /^[a-z][a-zA-Z0-9]*$/; // camelCase identifier (actions, procedures, fields)
const PASCAL = /^[A-Z][A-Za-z0-9]*$/; // model names
const SCREAMING = /^[A-Z][A-Z0-9_]*$/; // enum values, states, roles

export const Ident = z.string().regex(IDENT, 'must be camelCase (letters/digits, lowercase first)');
export const Pascal = z.string().regex(PASCAL, 'must be PascalCase');
export const Screaming = z.string().regex(SCREAMING, 'must be SCREAMING_SNAKE_CASE');

/** `"ADMIN|SUPPORT|@STAFF"` — roles and `@groups`; `system` only in transition roles. */
export const RoleExpr = z.string().min(1);

/** ISO-8601 duration (`PT30M`, `P30D`, `-PT24H`) or `$settings.<duration setting>`. */
export const Duration = z.string().min(2);
/** A $path to a child list (`$row.lines`, `$order.items`). */
const ListPath = z.string().regex(/^\$[A-Za-z][A-Za-z0-9_.]*$/, 'a $path to a list, e.g. "$row.lines"');

/**
 * Expressions are JSON values — no parser, no JavaScript:
 *   literals (string/number/boolean/null), `"$path"` strings, and single-key
 *   operator objects. Typed and compiled by `./expr.ts`.
 */
export type Expr =
  | null
  | boolean
  | number
  | string
  | { lit: unknown }
  | { fmt: string }
  | { add: Expr[] }
  | { sub: [Expr, Expr] }
  | { mul: [Expr, Expr] }
  | { neg: Expr }
  | { min: Expr[] }
  | { max: Expr[] }
  | { coalesce: Expr[] }
  | { mulDiv: [Expr, Expr, Expr]; round?: 'halfUp' | 'floor' }
  | { shift: [Expr, string | ShiftBy] }
  | { days: [Expr, Expr] }
  /** A checked TypeScript function of this app's (a `kind: "code"` file declares it). */
  | { call: string; args?: Expr[] }
  | { if: Predicate; then: Expr; else: Expr }
  // L4: over a child list (`$row.lines`), optionally only the rows matching `where`
  | { count: string; where?: Predicate }
  | { exists: string; where?: Predicate }
  | { sum: string; field: string; where?: Predicate }
  | { avg: string; field: string; where?: Predicate }
  | { min: string; field: string; where?: Predicate }
  | { max: string; field: string; where?: Predicate }
  // L5: text
  | { upper: Expr }
  | { lower: Expr }
  | { trim: Expr }
  | { len: Expr }
  | { slugify: Expr }
  | { concat: Expr[] }
  | { slice: [Expr, Expr] | [Expr, Expr, Expr] }
  | { replace: [Expr, Expr, Expr] }
  | { pad: [Expr, Expr] | [Expr, Expr, Expr] }
  // L6: numbers
  | { div: [Expr, Expr] }
  | { mod: [Expr, Expr] }
  | { abs: Expr }
  | { round: Expr | [Expr] | [Expr, Expr] }
  | { floor: Expr }
  | { ceil: Expr }
  | { random: [Expr, Expr] }
  | { uuid: true }
  | { code: Expr }
  // L7: dates, in the app's time zone
  | { startOf: [Expr, DateUnit] }
  | { endOf: [Expr, DateUnit] }
  | { part: [Expr, DatePart] }
  | { diff: [Expr, Expr, DiffUnit] }
  | { next: [Expr, Expr] }
  /** a quiz's points: the answers given (a json field) marked against a built form's right answers (a form field) */
  | { score: [Expr, Expr] };

export type DateUnit = 'day' | 'week' | 'month' | 'quarter' | 'year';
export type DatePart = 'year' | 'month' | 'day' | 'weekday' | 'hour' | 'minute';
export type DiffUnit = 'minutes' | 'hours' | 'days' | 'weeks' | 'months' | 'years';

/** `shift` by amounts taken from data, e.g. `{ "days": "$plan.durationDays" }`. */
export type ShiftBy = { days?: Expr; hours?: Expr; minutes?: Expr };

export const ExprSchema: z.ZodType<Expr> = z.lazy(() =>
  z.union([
    z.null(),
    z.boolean(),
    z.number(),
    z.string(),
    z.strictObject({ lit: z.unknown() }),
    z.strictObject({ fmt: z.string() }),
    z.strictObject({ add: z.array(ExprSchema).min(2) }),
    z.strictObject({ sub: z.tuple([ExprSchema, ExprSchema]) }),
    z.strictObject({ mul: z.tuple([ExprSchema, ExprSchema]) }),
    z.strictObject({ neg: ExprSchema }),
    z.strictObject({ min: z.array(ExprSchema).min(2) }),
    z.strictObject({ max: z.array(ExprSchema).min(2) }),
    z.strictObject({ coalesce: z.array(ExprSchema).min(2) }),
    z.strictObject({ mulDiv: z.tuple([ExprSchema, ExprSchema, ExprSchema]), round: z.enum(['halfUp', 'floor']).optional() }),
    z.strictObject({
      shift: z.tuple([
        ExprSchema,
        z.union([Duration, z.strictObject({ days: ExprSchema.optional(), hours: ExprSchema.optional(), minutes: ExprSchema.optional() })]),
      ]),
    }),
    z.strictObject({ days: z.tuple([ExprSchema, ExprSchema]) }),
    z.strictObject({ call: z.string(), args: z.array(ExprSchema).optional() }),
    z.strictObject({ if: PredicateSchema, then: ExprSchema, else: ExprSchema }),
    // L4: a child list's count, total, average, smallest or largest (a $path to a list: "$row.lines")
    z.strictObject({ count: ListPath, where: PredicateSchema.optional() }),
    z.strictObject({ exists: ListPath, where: PredicateSchema.optional() }),
    z.strictObject({ sum: ListPath, field: Ident, where: PredicateSchema.optional() }),
    z.strictObject({ avg: ListPath, field: Ident, where: PredicateSchema.optional() }),
    z.strictObject({ min: ListPath, field: Ident, where: PredicateSchema.optional() }),
    z.strictObject({ max: ListPath, field: Ident, where: PredicateSchema.optional() }),
    // L5: text
    z.strictObject({ upper: ExprSchema }),
    z.strictObject({ lower: ExprSchema }),
    z.strictObject({ trim: ExprSchema }),
    z.strictObject({ len: ExprSchema }),
    z.strictObject({ slugify: ExprSchema }),
    z.strictObject({ concat: z.array(ExprSchema).min(2) }),
    z.strictObject({ slice: z.union([z.tuple([ExprSchema, ExprSchema]), z.tuple([ExprSchema, ExprSchema, ExprSchema])]) }),
    z.strictObject({ replace: z.tuple([ExprSchema, ExprSchema, ExprSchema]) }),
    z.strictObject({ pad: z.union([z.tuple([ExprSchema, ExprSchema]), z.tuple([ExprSchema, ExprSchema, ExprSchema])]) }),
    // L6: numbers
    z.strictObject({ div: z.tuple([ExprSchema, ExprSchema]) }),
    z.strictObject({ mod: z.tuple([ExprSchema, ExprSchema]) }),
    z.strictObject({ abs: ExprSchema }),
    z.strictObject({ round: z.union([z.tuple([ExprSchema]), z.tuple([ExprSchema, ExprSchema]), ExprSchema]) }),
    z.strictObject({ floor: ExprSchema }),
    z.strictObject({ ceil: ExprSchema }),
    z.strictObject({ random: z.tuple([ExprSchema, ExprSchema]) }),
    z.strictObject({ uuid: z.literal(true) }),
    z.strictObject({ code: ExprSchema }),
    // L7: dates, in the app's time zone
    z.strictObject({ startOf: z.tuple([ExprSchema, z.enum(['day', 'week', 'month', 'quarter', 'year'])]) }),
    z.strictObject({ endOf: z.tuple([ExprSchema, z.enum(['day', 'week', 'month', 'quarter', 'year'])]) }),
    z.strictObject({ part: z.tuple([ExprSchema, z.enum(['year', 'month', 'day', 'weekday', 'hour', 'minute'])]) }),
    z.strictObject({ diff: z.tuple([ExprSchema, ExprSchema, z.enum(['minutes', 'hours', 'days', 'weeks', 'months', 'years'])]) }),
    /** T3: the occurrence of a repeat rule (a recurrence field) after a moment; null once the rule has ended */
    z.strictObject({ next: z.tuple([ExprSchema, ExprSchema]) }),
    z.strictObject({ score: z.tuple([ExprSchema, ExprSchema]) }),
  ]),
) as z.ZodType<Expr>;

/**
 * Predicates: `{ "<path or field>": <cond>, ... }` (keys AND-ed) plus the
 * combinators `all` / `any` / `not`. A cond is a bare value (equality), an
 * array (membership) or an operator object (`eq ne gt gte lt lte in nin isNull`).
 * Structure is checked by `./expr.ts`, which knows whether a predicate is
 * absolute (`$row.x` keys → TS boolean) or entity-relative (field keys → Prisma where).
 */
export type Predicate = Record<string, unknown>;
export const PredicateSchema = z.record(z.string(), z.unknown());

export const Tone = z.enum(['neutral', 'muted', 'primary', 'info', 'success', 'warning', 'danger']);
export type Tone = z.infer<typeof Tone>;

// ── steps (behaviour vocabulary shared by transitions, procedures, hooks, capabilities) ──

export type Step =
  | { assert: Predicate; message: string; status?: number }
  | { set: Record<string, Expr>; on?: string }
  | { update: string; where: Predicate; set: Record<string, Expr>; require?: boolean; message?: string; status?: number }
  | { adjust: string; id: Expr; field: string; by: Expr; min?: Expr; max?: Expr; message?: string; as?: string }
  | { create: string; data: Record<string, Expr>; as?: string }
  | { find: string; id?: Expr; where?: Predicate; orderBy?: string; as: string; require?: boolean; message?: string }
  | { each: string; as: string; do: Step[] }
  | { if: Predicate; then: Step[]; else?: Step[] }
  // L1: every row a query finds (at most `limit`, 1000), one at a time
  | { forEach: { entity: string; where?: Predicate; orderBy?: string; limit?: number }; as: string; do: Step[] }
  // L1: remove a row (`$alias` of a row, or an entity and its id), through its rules
  | { delete: string; id?: Expr }
  // L1: the row matching `where` changed by `data`, or made from both when there is none
  | { upsert: string; where: Predicate; data: Record<string, Expr>; as?: string }
  // L1: end the steps here (nothing after runs; nothing done so far is undone)
  | { stop: true }
  // P1: an email through the Outbox: to a user id, an email address, or several
  | { email: { to: Expr; template: string; data?: Record<string, Expr> } }
  // P2: a background job, with its inputs; `as` binds its id
  | { enqueue: { job: string; input?: Record<string, Expr> }; as?: string }
  | {
      transition: {
        workflow?: string;
        action: string;
        target?: string;
        targets?: string;
        when?: string[];
        where?: Predicate;
        note?: string;
        input?: Record<string, Expr>;
        require?: boolean;
      };
    }
  | { notify: { to: NotifyTarget | NotifyTarget[]; title: string; body?: string; link?: string; kind?: string; channels?: ('app' | 'email')[] } }
  | {
      aggregate: {
        entity: string;
        id: Expr;
        set: Record<string, { fn: 'count' | 'sum' | 'avg' | 'min' | 'max'; of: string; via: string; where?: Predicate; scale?: number }>;
      };
    }
  | { charge: { amount: Expr; card: string; reference?: Expr; onSuccess: Step[]; onFailure: Step[] } }
  | { stay: StayOp; as?: string }
  | { dispatch: DispatchOp; as?: string }
  | { use: string; with?: Record<string, unknown> };

/** A `stay` step: quote a stay (`as` binds `$q`), hold or release its nights, block, open or price nights. */
export type StayOp =
  | { quote: { listing: Expr; checkIn: Expr; checkOut: Expr; guests?: Expr; exclude?: Expr } }
  | { hold: { listing: Expr; checkIn: Expr; checkOut: Expr; booking: Expr } }
  | { release: { booking: Expr } }
  | { block: { listing: Expr; from: Expr; to?: Expr } }
  | { unblock: { listing: Expr; from: Expr; to?: Expr } }
  | { price: { listing: Expr; from: Expr; to?: Expr; price: Expr } };

/** A `dispatch` step: what a trip would cost, worked out on the server, bound as `$q` (`fareCents`, `distanceM`, `durationS`). */
export type DispatchOp = { quote: { tier: Expr; pickupLat: Expr; pickupLng: Expr; dropoffLat: Expr; dropoffLng: Expr } };

export type NotifyTarget = string | { roles: string[] };

const NotifyTargetSchema = z.union([z.string(), z.strictObject({ roles: z.array(z.string()).min(1) })]);
const Status = z.union([z.literal(400), z.literal(403), z.literal(404), z.literal(409), z.literal(422)]);

export const StepSchema: z.ZodType<Step> = z.lazy(() =>
  z.union([
    z.strictObject({ assert: PredicateSchema, message: z.string(), status: Status.optional() }),
    z.strictObject({ set: z.record(z.string(), ExprSchema), on: z.string().optional() }),
    z.strictObject({ update: Pascal, where: PredicateSchema, set: z.record(z.string(), ExprSchema), require: z.boolean().optional(), message: z.string().optional(), status: Status.optional() }),
    z.strictObject({
      adjust: Pascal,
      id: ExprSchema,
      field: Ident,
      by: ExprSchema,
      min: ExprSchema.optional(),
      max: ExprSchema.optional(),
      message: z.string().optional(),
      as: Ident.optional(),
    }),
    z.strictObject({ create: Pascal, data: z.record(z.string(), ExprSchema), as: Ident.optional() }),
    z.strictObject({
      find: Pascal,
      id: ExprSchema.optional(),
      where: PredicateSchema.optional(),
      orderBy: z.string().optional(),
      as: Ident,
      require: z.boolean().optional(),
      message: z.string().optional(),
    }),
    z.strictObject({ each: z.string(), as: Ident, do: z.array(StepSchema).min(1) }),
    z.strictObject({ if: PredicateSchema, then: z.array(StepSchema), else: z.array(StepSchema).optional() }),
    z.strictObject({
      forEach: z.strictObject({ entity: Pascal, where: PredicateSchema.optional(), orderBy: z.string().regex(/^[a-zA-Z0-9]+:(asc|desc)$/).optional(), limit: z.number().int().min(1).max(1000).optional() }),
      as: Ident,
      do: z.array(StepSchema).min(1),
    }),
    z.strictObject({ delete: z.string(), id: ExprSchema.optional() }),
    z.strictObject({ upsert: Pascal, where: PredicateSchema, data: z.record(z.string(), ExprSchema), as: Ident.optional() }),
    z.strictObject({ stop: z.literal(true) }),
    z.strictObject({ email: z.strictObject({ to: ExprSchema, template: Ident, data: z.record(Ident, ExprSchema).optional() }) }),
    z.strictObject({ enqueue: z.strictObject({ job: Ident, input: z.record(Ident, ExprSchema).optional() }), as: Ident.optional() }),
    z.strictObject({
      transition: z.strictObject({
        workflow: Ident.optional(),
        action: Ident,
        target: z.string().optional(),
        targets: z.string().optional(),
        when: z.array(Screaming).optional(),
        where: PredicateSchema.optional(),
        note: z.string().optional(),
        input: z.record(z.string(), ExprSchema).optional(),
        require: z.boolean().optional(),
      }),
    }),
    z.strictObject({
      notify: z.strictObject({
        to: z.union([NotifyTargetSchema, z.array(NotifyTargetSchema).min(1)]),
        title: z.string(),
        body: z.string().optional(),
        link: z.string().optional(),
        /** A category the person can filter by in the notification centre ("approvals", "messages"). */
        kind: z.string().regex(/^[a-z][a-zA-Z0-9-]{0,39}$/).optional(),
        /** P1: where it goes: in the app (the default) and/or by email, through the Outbox */
        channels: z.array(z.enum(['app', 'email'])).min(1).optional(),
      }),
    }),
    /** Say something in a record's chat (`backend.chat.records`), as the app: "Your driver is on the way". */
    z.strictObject({ chat: z.strictObject({ say: z.string().min(1), on: z.string().optional() }) }),
    /** Files a form staged before the record existed (an `attachments` element's token) become that record's. */
    z.strictObject({ attach: z.strictObject({ stage: ExprSchema, to: z.string() }) }),
    z.strictObject({
      aggregate: z.strictObject({
        entity: Pascal,
        id: ExprSchema,
        set: z.record(
          z.string(),
          z.strictObject({
            fn: z.enum(['count', 'sum', 'avg', 'min', 'max']),
            of: z.string(),
            via: Ident,
            where: PredicateSchema.optional(),
            scale: z.number().int().positive().optional(),
          }),
        ),
      }),
    }),
    z.strictObject({
      charge: z.strictObject({
        amount: ExprSchema,
        card: z.string(),
        reference: ExprSchema.optional(),
        onSuccess: z.array(StepSchema),
        onFailure: z.array(StepSchema),
      }),
    }),
    z.strictObject({
      dispatch: z.strictObject({ quote: z.strictObject({ tier: ExprSchema, pickupLat: ExprSchema, pickupLng: ExprSchema, dropoffLat: ExprSchema, dropoffLng: ExprSchema }) }),
      as: Ident.optional(),
    }),
    z.strictObject({
      stay: z.union([
        z.strictObject({ quote: z.strictObject({ listing: ExprSchema, checkIn: ExprSchema, checkOut: ExprSchema, guests: ExprSchema.optional(), exclude: ExprSchema.optional() }) }),
        z.strictObject({ hold: z.strictObject({ listing: ExprSchema, checkIn: ExprSchema, checkOut: ExprSchema, booking: ExprSchema }) }),
        z.strictObject({ release: z.strictObject({ booking: ExprSchema }) }),
        z.strictObject({ block: z.strictObject({ listing: ExprSchema, from: ExprSchema, to: ExprSchema.optional() }) }),
        z.strictObject({ unblock: z.strictObject({ listing: ExprSchema, from: ExprSchema, to: ExprSchema.optional() }) }),
        z.strictObject({ price: z.strictObject({ listing: ExprSchema, from: ExprSchema, to: ExprSchema.optional(), price: ExprSchema }) }),
      ]),
      as: Ident.optional(),
    }),
    /** A fragment's steps, here; `with` fills its params (a whole "{@name}" string takes the value as it is). */
    z.strictObject({ use: Ident, with: z.record(Ident, z.unknown()).optional() }),
  ]),
) as z.ZodType<Step>;
/** A list of steps (a fragment's, checked once its params are filled in). */
export const StepListSchema = z.array(StepSchema);

// ── manifest: app + backend ────────────────────────────────────────────────────

/** A relation, or a path of relations: `patient`, `appointment.patient` (A2). */
const ViaPath = z.string().regex(/^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*){0,3}$/, 'a relation or a path of relations, such as patient or appointment.patient');

export const FIELD_TYPES = ['string', 'text', 'int', 'money', 'boolean', 'date', 'datetime'] as const;
export const OnDelete = z.enum(['Cascade', 'Restrict', 'SetNull', 'NoAction']);

/**
 * Who may see and change a field (A4): `see` and `edit` are role expressions. A role outside `see` never receives the
 * field (lists, records, includes, exports, live), can't sort, filter or search by it, and can't write it; a role
 * outside `edit` can read it but not set it. Leave both out and every role that may read the record sees the field.
 */
const FieldAccess = { see: RoleExpr.optional(), edit: RoleExpr.optional() };
const EnumFieldSchema = z.strictObject({
  values: z.array(Screaming).min(1),
  optional: z.boolean().optional(),
  default: Screaming.optional(),
  /** D3: several of the values at once (a multi-select, kept as a list) */
  many: z.boolean().optional(),
  ...FieldAccess,
});
const RelationFieldSchema = z.strictObject({
  relation: z.string().regex(PASCAL),
  /** required for a one-row relation; a many-to-many one (`many`) has no key to delete through */
  onDelete: OnDelete.optional(),
  optional: z.boolean().optional(),
  unique: z.boolean().optional(),
  inverse: Ident.optional(),
  /** D11: many-to-many: a list of rows of the other entity (a task's tags, a course's teachers) */
  many: z.boolean().optional(),
  /** D12: a relation to the same entity that makes a tree (folders, categories): loops are refused, subtrees readable */
  tree: z.boolean().optional(),
  /** D14: filled in on create when not sent: `$actor` (the signed-in account, for a relation to User) */
  default: z.literal('$actor').optional(),
  /** P9: a many-to-many to tags, filled from the #hashtags in this text field */
  fromText: Ident.optional(),
  ...FieldAccess,
});
/** D13: a value the server keeps: from other fields of the row (`computed`), or from a child list (`count`, `sum` …). */
const DerivedFieldSchema = z.union([
  /** a template ("{firstName} {lastName}") or an expression over the row; `type` when it can't be told (decimal, say) */
  z.strictObject({ computed: z.union([z.string().min(1), z.lazy(() => ExprSchema)]), type: z.enum(['string', 'text', 'int', 'money', 'decimal', 'boolean', 'date', 'datetime']).optional(), ...FieldAccess }),
  z.strictObject({ count: z.string().min(1), where: z.lazy(() => PredicateSchema).optional(), ...FieldAccess }),
  z.strictObject({ sum: z.string().min(1), where: z.lazy(() => PredicateSchema).optional(), ...FieldAccess }),
  z.strictObject({ min: z.string().min(1), where: z.lazy(() => PredicateSchema).optional(), ...FieldAccess }),
  z.strictObject({ max: z.string().min(1), where: z.lazy(() => PredicateSchema).optional(), ...FieldAccess }),
  z.strictObject({ avg: z.string().min(1), where: z.lazy(() => PredicateSchema).optional(), ...FieldAccess }),
]);
/** The shorthand with who may see and change it: `{ "type": "money?", "see": "@STAFF", "edit": "ADMIN" }`. */
const TypedFieldSchema = z.strictObject({ type: z.string().min(3), ...FieldAccess });
/** `"type[!unique][?][=default]"` shorthand, an enum, a relation, a shorthand with access rules, or a derived value. */
export const FieldDefSchema = z.union([z.string().min(3), EnumFieldSchema, RelationFieldSchema, TypedFieldSchema, DerivedFieldSchema]);

export const AccessSchema = z
  .strictObject({
    list: RoleExpr.optional(),
    detail: RoleExpr.optional(),
    create: RoleExpr.optional(),
    update: RoleExpr.optional(),
    delete: RoleExpr.optional(),
  })
  .optional();

export const EntitySchema = z.strictObject({
  model: Pascal,
  expose: z.enum(['crud', 'none']).optional(),
  /** `true`: who created and last changed each row (createdById / updatedById). `"log"`: also every write in an audit log, with what changed (P3). */
  audit: z.union([z.boolean(), z.literal('log')]).optional(),
  /**
   * P5: deleting moves a row to the trash (hidden everywhere, restorable) instead of removing it; its children that
   * keep a trash go with it. A duration ("P30D") empties the trash of rows older than that; `true` keeps them until
   * someone empties it.
   */
  trash: z.union([z.literal(true), z.string().regex(/^P(?:\d+[YMWD])+$/, 'a duration in days, weeks, months or years: "P30D"')]).optional(),
  /**
   * P14: people who may create these bring them in from a CSV or XLSX file (columns mapped to fields, a dry run, then
   * a background import through every rule). `key`: a field rows are matched by: a row whose key exists changes that
   * record instead of adding one.
   */
  import: z.union([z.literal(true), z.strictObject({ key: Ident.optional() })]).optional(),
  /**
   * A5: whoever may edit a record shares it: with people (`people`, to read or edit it, inside the workspace), and/or
   * by a read-only link (`link`: how long one lasts at most, "P30D").
   */
  share: z.strictObject({ people: z.boolean().optional(), link: z.string().regex(/^P\d+[DW]$/, 'a duration in days or weeks: "P30D"').optional() }).optional(),
  /**
   * L15: child lists written with the record in one save (an invoice with its lines): back-relation names. Create
   * and update take them as arrays; on update, a row with its `id` is changed, one without is added, one left out is
   * removed. Each child's own rules hold; the record's run once, on the finished whole.
   */
  children: z.array(Ident).min(1).max(5).optional(),
  /**
   * P6/P8: a discussion on each record: whoever may open it reads the comments; `roles` write them (default the same
   * people); `edit` is how long an author may edit one (default PT15M). @mentions tell the people named who may read it.
   */
  comments: z.union([z.literal(true), z.strictObject({ roles: RoleExpr.optional(), edit: z.string().regex(/^PT(\d+H)?(\d+M)?$/, 'a duration such as PT15M').optional() })]).optional(),
  /** A1: `false` keeps this entity's rows outside any workspace (shared by the whole app) */
  tenant: z.boolean().optional(),
  /** L9: an edit must say which version it saw (`_ifUnchangedSince`, the `updatedAt` it read); a stale one gets 409 instead of overwriting someone else's change. */
  version: z.boolean().optional(),
  label: z.array(Ident).min(1).optional(),
  fields: z.record(Ident, FieldDefSchema),
  system: z.array(Ident).optional(),
  numbering: z
    .strictObject({
      field: Ident,
      prefix: z.string(),
      pad: z.number().int().min(1).max(12),
      start: z.number().int().min(0).optional(),
      /** D19: a fresh series each year (`INV-2026-0001`), or per parent record (a relation: each project's tasks from 1) */
      per: z.union([z.literal('year'), Ident]).optional(),
    })
    .optional(),
  unique: z.array(z.array(Ident).min(2)).optional(),
  /** D16: extra database indexes for the reads this entity serves (`[["state", "dueAt"]]`) */
  indexes: z.array(z.array(Ident).min(1).max(5)).optional(),
  /** D16/P10: full-text search over these fields (`?q=` matches words, best first) instead of a plain "contains" */
  search: z.strictObject({ fulltext: z.array(Ident).min(1) }).optional(),
  api: AccessSchema,
  ui: z
    .strictObject({
      list: z.array(z.string()).optional(),
      form: z.array(Ident).optional(),
      search: z.array(Ident).optional(),
      dateField: Ident.optional(),
      public: z.array(Ident).optional(),
      publicKey: Ident.optional(),
      /** Query params the list endpoints accept: `?minPrice=` → `{ field: "nightlyCents", op: "gte" }`. */
      filters: z.record(Ident, z.strictObject({ field: Ident, op: z.enum(['eq', 'gte', 'lte', 'in']) })).optional(),
      /**
       * A hand-kept order (a board's cards): `true` adds a system field `rank`, or name a `string?` field. Rows sort by it and
       * `POST /<entities>/:id/move` places one between two others.
       */
      rank: z.union([z.literal(true), Ident]).optional(),
    })
    .optional(),
  /** Files on a record (`attachments` element): `true` for images and PDFs, or the rules. */
  attachments: z
    .union([
      z.literal(true),
      z.strictObject({
        accept: z.array(z.enum(['image', 'pdf', 'office', 'text', 'archive', 'media'])).min(1).optional(),
        maxMb: z.number().int().min(1).max(200).optional(),
        max: z.number().int().min(1).max(200).optional(),
        /** who may add files (default: the roles that may update the record, and its owner) */
        add: RoleExpr.optional(),
        /** who may remove one (default: whoever added it, and the roles that may update the record) */
        remove: z.union([z.literal('uploader'), RoleExpr]).optional(),
      }),
    ])
    .optional(),
  publicWhere: PredicateSchema.optional(),
  /**
   * Rows a role may see at all (A3), as a condition on literal values: `{ "CUSTOMER": { "internal": false } }`. Applies to
   * every read and write of that role; on create its equalities are filled in, on update they can't be changed.
   */
  rows: z.record(z.string().regex(/^@?[A-Z][A-Z0-9_]*$/), PredicateSchema).optional(),
  detail: z.strictObject({ include: z.record(Ident, z.array(Ident)) }).optional(),
  invariants: z
    .array(
      z.union([
        z.strictObject({
          /** when it is checked: `create` / `update` / `delete` by anyone who writes (steps too); `edit` only when someone edits the record directly (a lock such as "no edits once shipped") */
          on: z.array(z.enum(['create', 'update', 'delete', 'edit'])).min(1).optional(),
          test: PredicateSchema,
          message: z.string(),
          status: Status.optional(),
        }),
        /** A link between two rows of one entity (a task waiting on a task) may never close a loop. */
        z.strictObject({ acyclic: z.strictObject({ from: Ident, to: Ident }), message: z.string().optional() }),
      ]),
    )
    .optional(),
  hooks: z
    .strictObject({
      /** after someone creates or edits the record directly (the CRUD endpoints); workflow writes run `onCreate` / `onUpdate` / `onChange` */
      afterWrite: z.array(StepSchema).optional(),
      afterDelete: z.array(StepSchema).optional(),
      /** after a create only */
      onCreate: z.array(StepSchema).optional(),
      /** after an update only (`$old` is the row before) */
      onUpdate: z.array(StepSchema).optional(),
      /** after a delete (`$row` is the row that was removed) */
      onDelete: z.array(StepSchema).optional(),
      /** after an update that changed this field (`state` for a workflow move): `{ "status": [ …steps ] }` */
      onChange: z.record(Ident, z.array(StepSchema)).optional(),
    })
    .optional(),
});
export type EntitySpec = z.infer<typeof EntitySchema>;

export const SettingSchema = z.strictObject({
  type: z.enum(['int', 'money', 'string', 'boolean', 'duration']),
  value: z.union([z.number(), z.string(), z.boolean()]),
  label: z.string().optional(),
  env: z.string().regex(/^[A-Z][A-Z0-9_]*$/).optional(),
  public: z.boolean().optional(),
  /**
   * L8: who may change it while the app runs (a yes/no one is a feature flag); the change counts at once, everywhere
   * the setting is read, and survives a restart.
   */
  editable: RoleExpr.optional(),
  /** a line under it where it is changed */
  hint: z.string().optional(),
});

/** L16: a named read of an entity's rows (`GET /<app>/reads/<name>`): a leaderboard, the open slots, what is due. */
const ReadSpecSchema = z.strictObject({
  entity: Pascal,
  /** which rows: fields of the entity; values may be `$input.<name>`, `$actor.id`, `$now`, `$settings.<key>` */
  where: PredicateSchema.optional(),
  /** "field:asc" / "field:desc", or several in order */
  orderBy: z.union([z.string().regex(/^[a-zA-Z0-9]+:(asc|desc)$/), z.record(Ident, z.enum(['asc', 'desc']))]).optional(),
  limit: z.number().int().min(1).max(200).optional(),
  /** who may run it (default: whoever may list the entity); "public" for visitors (then only public fields) */
  roles: z.union([z.literal('public'), RoleExpr]).optional(),
  /** what the caller says (`?minPrice=…`), typed */
  input: z.record(Ident, z.strictObject({ type: z.enum(['int', 'string', 'date', 'datetime', 'boolean']), required: z.boolean().optional() })).optional(),
});

/**
 * U1–U9, A9: the account lifecycle. `true` turns on what most apps want (password reset, changing one's password and
 * address, two-factor sign-in for whoever wants it, signed-in devices, closing one's account, and the admin's account
 * list with invitations); the object form tunes it.
 */
const AuthSchema = z.union([
  z.literal(true),
  z.strictObject({
    /** a reset link by email (default true) */
    reset: z.boolean().optional(),
    /** new sign-ups confirm their address before they can sign in: every role that signs up (`true`), or these */
    verify: z.union([z.boolean(), RoleExpr]).optional(),
    /** who may invite people (default ADMIN), and to which roles (default the staff roles); `false`: nobody */
    invite: z.union([z.literal(false), RoleExpr, z.strictObject({ by: RoleExpr, roles: RoleExpr })]).optional(),
    /** offered to everyone (default true); `{ "require": "OWNER|ADMIN" }` makes these roles turn it on */
    twoFactor: z.union([z.boolean(), z.strictObject({ require: RoleExpr })]).optional(),
    /** sign in from a link sent by email, instead of a password */
    magicLink: z.boolean().optional(),
    /** people may close their own account (default true) */
    deleteAccount: z.boolean().optional(),
    /** who manages accounts (default ADMIN) */
    admin: RoleExpr.optional(),
  }),
]);

/**
 * A1: workspaces (teams, organisations). Every entity's rows belong to one workspace (`"tenant": false` opts one out),
 * and people see only the workspaces they are members of, in the role they hold there.
 */
const TenancySchema = z.strictObject({
  /** the workspace entity (it needs a name field) */
  entity: Pascal,
  /** workspace roles, most powerful first: the first owns a workspace (who starts one gets it) */
  roles: z.array(z.strictObject({ name: Screaming, label: z.string(), description: z.string().optional() })).min(2).max(8),
  /** who invites people and changes their roles (default the first two roles) */
  manage: RoleExpr.optional(),
  /** account roles that may start a workspace (default every role) */
  create: RoleExpr.optional(),
  /** plans and their limits, by the value of the workspace's plan field (an enum, default `plan`) */
  plans: z
    .strictObject({
      field: Ident.optional(),
      limits: z.record(Screaming, z.strictObject({ seats: z.number().int().min(1).optional(), /** P23: a monthly price: owners pay for it by card */ priceCents: z.number().int().min(1).optional() })),
      /** P23: renewals fall on this day of the month (default: the day the plan was taken) */
      billingDay: z.number().int().min(1).max(28).optional(),
    })
    .optional(),
  /** A11: owners define their own roles: a built-in role less some abilities */
  customRoles: z.boolean().optional(),
  /** anyone may sign up and start a workspace in one step (`POST /workspaces/sign-up`; their account role is USER) */
  signUp: z.boolean().optional(),
});

export const BackendSchema = z.strictObject({
  roles: z.array(z.strictObject({ name: Screaming, label: z.string(), staff: z.boolean(), description: z.string().optional() })),
  auth: AuthSchema.optional(),
  tenancy: TenancySchema.optional(),
  groups: z.record(Screaming, RoleExpr).optional(),
  scopes: z
    .array(
      z.strictObject({
        role: Screaming,
        /** The entity a signed-in person of this role is, or "User" when rows point straight at the account. */
        principal: Pascal,
        userField: Ident.optional(),
        /** `via`: the relation to the principal. `through`: the relation to a row this role owns (an order's line, through its order). */
        /**
         * `via`: the relation that points at the principal; a path of relations (`"appointment.patient"`, A2); or several
         * (`["sender", "recipient"]`: a row belongs to whoever either one points at). `through`: a parent the role owns.
         */
        /** `reads: "all"`: every person of the role reads every row (a feed's posts); only the owner changes or deletes one. */
        entities: z.array(z.union([z.strictObject({ entity: Pascal, via: z.union([ViaPath, z.array(ViaPath).min(1).max(4)]), reads: z.literal('all').optional() }), z.strictObject({ entity: Pascal, through: Ident, reads: z.literal('all').optional() })])),
      }),
    )
    .optional(),
  settings: z.record(Ident, SettingSchema).optional(),
  entities: z.array(EntitySchema).min(1),
  /** L16: named reads of an entity's rows, with inputs (a leaderboard, today's free slots) */
  reads: z.record(Ident, ReadSpecSchema).optional(),
  /**
   * P1: email templates, sent with an `email` step through the Outbox (and shown in the dev Mailbox until a real
   * provider is set up). `subject` and `body` are templates over the step's `$row` and `data`; the body's blank lines
   * are paragraphs, and `[label](url)` a link.
   */
  emails: z.record(Ident, z.strictObject({ subject: z.string().min(1), body: z.string().min(1), cta: z.strictObject({ label: z.string(), url: z.string() }).optional() })).optional(),
  /**
   * P11: named reports (`GET /<app>/reports/<name>`): totals over an entity's rows, grouped by a field or a stretch of
   * time, over every row the reader may see. `by`: a field or `<dateField>:day|week|month|quarter|year|hour|weekday`;
   * `measures`: `count`, `sum:<field>`, `avg:<field>`, `min:<field>`, `max:<field>`, `distinct:<field>`,
   * `median:<field>`, `p90:<field>`; `period` (`month`, `ytd`, `90d` …) and `where` narrow it; `roles` read it.
   */
  reports: z
    .record(
      Ident,
      z.strictObject({
        entity: Pascal,
        by: z.string().regex(/^[a-z][A-Za-z0-9]*(:(day|week|month|quarter|year|hour|weekday))?$/, 'a field, or a date field and a unit: "startsAt:month"').optional(),
        measures: z.array(z.string().regex(/^(count|(sum|avg|min|max|distinct|median|p90):[a-z][A-Za-z0-9]*)$/, '"count" or "sum:<field>" (avg, min, max, distinct, median, p90)')).min(1).max(8).optional(),
        period: z.enum(['today', 'yesterday', '7d', '30d', '90d', '12m', 'week', 'lastWeek', 'month', 'lastMonth', 'quarter', 'lastQuarter', 'year', 'ytd', 'lastYear']).optional(),
        where: PredicateSchema.optional(),
        roles: RoleExpr.optional(),
        label: z.string().optional(),
      }),
    )
    .optional(),
  /**
   * Chat between people (the `chat` element). `direct`: who may start a conversation with whom — a role expression for
   * roles that talk among themselves, or a pair for two sides. `groups`: who may start a group. `records`: a chat on each
   * record of an entity for the people on it (`members`: paths to User ids) and staff who may see it. `calls`: voice and
   * video calls and screen sharing, up to four people.
   */
  chat: z
    .strictObject({
      direct: z.array(z.union([RoleExpr, z.tuple([RoleExpr, RoleExpr])])).optional(),
      groups: RoleExpr.optional(),
      records: z.array(z.strictObject({ entity: Pascal, members: z.array(z.string().regex(/^\$row\./, '"$row.<path to a User id>"')).min(1), staff: RoleExpr.optional() })).optional(),
      calls: z.union([z.boolean(), z.strictObject({ video: z.boolean().optional(), screen: z.boolean().optional() })]).optional(),
      files: z.union([z.boolean(), z.strictObject({ accept: z.array(z.enum(['image', 'pdf', 'office', 'text', 'archive', 'media'])).min(1).optional(), maxMb: z.number().int().min(1).max(200).optional() })]).optional(),
    })
    .optional(),
});
export type BackendSpec = z.infer<typeof BackendSchema>;

// ── manifest: frontend (semantic UI) ──────────────────────────────────────────

const Span = z.number().int().min(1).max(12);
const PageLink = z.strictObject({ page: z.string(), param: z.record(z.string(), z.string()).optional() });
const Period = z.enum(['today', '7d', '30d', 'all']);
const RowActions = z.strictObject({
  transitions: z.union([z.literal(true), z.array(Ident)]).optional(),
  procedures: z.array(Ident).optional(),
});
const ListFilter = z.strictObject({
  state: z.array(Screaming).optional(),
  where: z.record(z.string(), z.unknown()).optional(),
});
const Tab = z.strictObject({ label: z.string(), state: z.array(Screaming).optional(), where: z.record(z.string(), z.unknown()).optional() });

/** A lucide icon name (validated against lucide-react's exports by app:check). */
export const IconName = z.string().regex(/^[A-Z][A-Za-z0-9]*$/, 'a lucide icon name, e.g. "ShoppingBag"');
/** A photo: unsplash:<photo id> (sized where it is drawn), an absolute https URL or a site path. */
export const ImageUrl = z.string().regex(/^(https:\/\/|\/|unsplash:[A-Za-z0-9_-]+$)/, 'unsplash:<photo id>, an https:// URL or a /path');
const Cta = z.strictObject({
  label: z.string(),
  page: z.string(),
  query: z.record(z.string(), z.string()).optional(),
  params: z.record(z.string(), z.string()).optional(), // fixed route params, e.g. { "slug": "home-kitchen" }
  icon: IconName.optional(),
  style: z.enum(['button', 'link']).optional(), // link: an underlined text link instead of a button
});
const IconItem = z.strictObject({ icon: IconName, title: z.string(), text: z.string().optional(), link: Cta.omit({ label: true, style: true, params: true }).extend({ label: z.string().optional() }).optional() });
const Perk = z.strictObject({ icon: IconName, title: z.string(), text: z.string().optional() });

const BlockBase = {
  title: z.string().optional(),
  description: z.string().optional(),
  eyebrow: z.string().optional(), // small overline above the title
  span: Span.optional(),
  roles: RoleExpr.optional(),
};

const block = <T extends z.ZodRawShape>(type: string, shape: T) =>
  z.strictObject({ type: z.literal(type), ...BlockBase, ...shape });

export const BlockSchema = z.discriminatedUnion('type', [
  // storefront
  block('hero', {
    heading: z.string(),
    subheading: z.string().optional(),
    imageUrl: z.string().optional(),
    cta: Cta.optional(),
    variant: z.enum(['split', 'overlay', 'centered', 'compact']).optional(),
    eyebrow: z.string().optional(),
    icon: IconName.optional(),
    secondaryCta: Cta.optional(),
    stats: z.array(z.strictObject({ value: z.string(), label: z.string() })).max(4).optional(),
    tone: Tone.optional(),
    align: z.enum(['left', 'center']).optional(),
  }),
  block('banner', { text: z.string(), tone: Tone.optional(), link: z.strictObject({ label: z.string(), page: z.string() }).optional() }),
  block('richText', { markdown: z.string() }),
  block('features', {
    items: z.array(IconItem).min(1).max(12),
    style: z.enum(['bar', 'cards', 'steps', 'list']).optional(),
    columns: z.union([z.literal(2), z.literal(3), z.literal(4)]).optional(),
  }),
  block('promo', {
    eyebrow: z.string().optional(),
    heading: z.string(),
    text: z.string().optional(),
    image: ImageUrl,
    cta: Cta.optional(),
    align: z.enum(['left', 'right']).optional(),
    tone: z.enum(['light', 'dark', 'primary']).optional(),
  }),
  block('testimonials', {
    entity: Pascal,
    quote: Ident,
    author: Ident,
    heading: Ident.optional(),
    rating: z.strictObject({ field: Ident, scale: z.number().int().positive().optional() }).optional(),
    product: z.strictObject({ field: Ident, title: Ident, link: PageLink.optional() }).optional(),
    filter: z.record(z.string(), z.unknown()).optional(),
    sort: z.string().optional(),
    limit: z.number().int().positive().max(12).optional(),
    style: z.enum(['cards', 'quote']).optional(), // quote: one large pull quote
  }),
  block('brandStrip', { entity: Pascal, name: Ident, logo: Ident.optional(), link: PageLink.optional(), limit: z.number().int().positive().optional() }),
  block('cta', {
    eyebrow: z.string().optional(),
    heading: z.string(),
    text: z.string().optional(),
    primary: Cta,
    secondary: Cta.optional(),
    image: ImageUrl.optional(),
    tone: z.enum(['primary', 'dark', 'light']).optional(),
  }),
  block('categoryTiles', {
    entity: Pascal,
    titleField: Ident,
    imageField: Ident.optional(),
    link: PageLink,
    sort: z.string().optional(),
    limit: z.number().int().positive().optional(),
    style: z.enum(['overlay', 'caption']).optional(), // caption: the name under the image
    aspect: z.enum(['portrait', 'square', 'landscape']).optional(),
    columns: z.union([z.literal(2), z.literal(3), z.literal(4)]).optional(),
  }),
  block('productGrid', {
    entity: Pascal,
    card: z.strictObject({
      title: Ident,
      price: Ident,
      compareAt: Ident.optional(),
      image: Ident.optional(),
      subtitle: z.string().optional(),
      brand: Ident.optional(),
      rating: z.strictObject({ avg: Ident, count: Ident, scale: z.number().int().positive() }).optional(),
      badge: z.strictObject({ field: Ident, text: z.string() }).optional(),
      sale: z.boolean().optional(),
      new: z.strictObject({ field: Ident, days: z.number().int().positive() }).optional(),
    }),
    link: PageLink,
    filter: z.record(z.string(), z.unknown()).optional(),
    exclude: z.string().optional(),
    search: z.boolean().optional(),
    facets: z.array(Ident).optional(),
    sortOptions: z.array(z.strictObject({ label: z.string(), value: z.string() })).optional(),
    sort: z.string().optional(),
    limit: z.number().int().positive().optional(),
    pageSize: z.number().int().positive().optional(),
  }),
  block('productDetail', {
    record: Ident,
    title: Ident,
    description: Ident.optional(),
    highlights: Ident.optional(),
    image: Ident.optional(),
    brand: Ident.optional(),
    category: z.strictObject({ field: Ident, link: PageLink }).optional(),
    rating: z.strictObject({ avg: Ident, count: Ident, scale: z.number().int().positive() }).optional(),
    variants: z.strictObject({
      from: Ident,
      label: Ident,
      price: Ident,
      compareAt: Ident.optional(),
      stock: Ident,
      image: Ident.optional(),
      options: z.array(Ident).optional(),
      maxQty: z.number().int().positive().optional(),
      swatches: z.record(z.string(), z.string().regex(/^#[0-9a-fA-F]{3,8}$/, 'a hex colour')).optional(),
    }),
    cart: z.string(),
    gallery: z.strictObject({ from: Ident, url: Ident, alt: Ident.optional() }).optional(),
    breadcrumbs: z.boolean().optional(),
    perks: z.array(Perk).max(4).optional(),
    tabs: z.boolean().optional(),
    addLabel: z.string().optional(), // e.g. "Add to bag"
    buyLabel: z.string().optional(),
  }),
  block('reviews', {
    record: Ident,
    entity: Pascal,
    via: Ident,
    rating: Ident,
    heading: Ident.optional(),
    body: Ident.optional(),
    author: Ident.optional(),
    date: Ident.optional(),
    verified: Ident.optional(),
    summary: z.strictObject({ avg: Ident, count: Ident, scale: z.number().int().positive() }).optional(),
    write: z.strictObject({ procedure: Ident }).optional(),
  }),
  block('cart', {
    variant: z.strictObject({
      entity: Pascal,
      label: Ident,
      price: Ident,
      stock: Ident,
      image: Ident.optional(),
      product: z.strictObject({ field: Ident, title: Ident, image: Ident.optional(), link: PageLink.optional() }),
    }),
    checkout: z.string(),
    continue: z.string().optional(),
    freeShipping: z.boolean().optional(),
    perks: z.array(Perk).max(4).optional(),
  }),
  block('payment', { procedure: Ident, payment: z.string(), testCards: z.boolean().optional(), done: PageLink.optional() }),
  block('authForm', { mode: z.enum(['signIn', 'register']), registration: Ident.optional(), heading: z.string().optional(), subheading: z.string().optional(), demo: z.boolean().optional() }),
  // data
  block('table', {
    entity: Pascal,
    columns: z.array(z.string()).optional(),
    tabs: z.array(Tab).optional(),
    filter: ListFilter.optional(),
    scope: z.literal('own').optional(),
    search: z.boolean().optional(),
    facets: z.array(Ident).optional(),
    sort: z.string().optional(),
    pageSize: z.number().int().positive().optional(),
    limit: z.number().int().positive().optional(),
    rowLink: PageLink.optional(),
    rowActions: RowActions.optional(),
    create: z.boolean().optional(),
    empty: z.string().optional(),
  }),
  block('cards', {
    entity: Pascal,
    titleField: Ident,
    fields: z.array(z.string()).optional(),
    image: Ident.optional(),
    iconField: Ident.optional(),
    filter: ListFilter.optional(),
    scope: z.literal('own').optional(),
    sort: z.string().optional(),
    limit: z.number().int().positive().optional(),
    rowLink: PageLink.optional(),
    rowActions: RowActions.optional(),
    create: z.boolean().optional(),
    edit: z.boolean().optional(),
    remove: z.boolean().optional(),
    empty: z.string().optional(),
  }),
  block('record', {
    record: Ident,
    header: z.strictObject({ title: z.string(), subtitle: z.string().optional(), state: z.boolean().optional(), facts: z.array(z.string()).max(4).optional() }).optional(),
    sections: z.array(z.strictObject({ title: z.string().optional(), icon: IconName.optional(), fields: z.array(z.string()).min(1) })).optional(),
    edit: z.boolean().optional(),
    audience: z.enum(['staff', 'customer']).optional(),
  }),
  block('related', {
    record: Ident,
    include: Ident.optional(),
    entity: Pascal.optional(),
    via: Ident.optional(),
    columns: z.array(z.string()).min(1),
    rowLink: PageLink.optional(),
    rowActions: RowActions.optional(),
    create: z.boolean().optional(),
    empty: z.string().optional(),
  }),
  block('form', {
    entity: Pascal,
    mode: z.enum(['create', 'edit']),
    record: Ident.optional(),
    fields: z.array(Ident).optional(),
    /** how the fields are laid out (runtime/web/forms.tsx FormLayout) */
    layout: z.enum(['columns', 'single', 'sections', 'inline', 'aside', 'steps']).optional(),
    onSuccess: z.strictObject({ page: z.string().optional(), toast: z.string().optional() }).optional(),
  }),
  block('crud', {
    entity: Pascal,
    columns: z.array(z.string()).optional(),
    tabs: z.array(Tab).optional(),
    search: z.boolean().optional(),
    facets: z.array(Ident).optional(),
    sort: z.string().optional(),
    rowLink: PageLink.optional(),
    rowActions: RowActions.optional(),
    create: z.boolean().optional(),
    edit: z.boolean().optional(),
    remove: z.boolean().optional(),
    scope: z.literal('own').optional(),
  }),
  block('kpi', {
    entity: Pascal,
    metric: z.string(),
    filter: z.strictObject({ state: z.array(Screaming).optional() }).optional(),
    period: Period.optional(),
    format: z.enum(['count', 'money']).optional(),
    link: z.string().optional(),
    icon: IconName.optional(),
    tone: Tone.optional(),
    compare: z.boolean().optional(),
  }),
  block('chart', {
    entity: Pascal,
    metric: z.string(),
    kind: z.enum(['donut', 'bar']),
    period: Period.optional(),
    filter: z.strictObject({ state: z.array(Screaming).optional() }).optional(),
  }),
  block('stats', { workflow: Ident }),
  block('queue', {
    entity: Pascal,
    filter: ListFilter,
    titleField: z.string(),
    fields: z.array(z.string()).optional(),
    actions: z.union([z.boolean(), z.array(Ident)]).optional(),
    procedures: z.array(Ident).optional(),
    rowLink: PageLink.optional(),
    limit: z.number().int().positive().optional(),
    empty: z.string().optional(),
  }),
  block('diagram', { workflows: z.array(Ident).min(1) }),
  block('erd', {}),
  block('staffUsers', {
    /** Show only these staff roles (default: every staff role). */
    show: z.array(Screaming).min(1).optional(),
    columns: z.array(z.enum(['name', 'email', 'role', 'status', 'joined'])).min(1).optional(),
    search: z.boolean().optional(),
    empty: z.string().optional(),
  }),
  // workflow
  block('workflowActions', {
    record: Ident,
    workflow: Ident.optional(),
    procedures: z.array(Ident).optional(),
    exclude: z.array(Ident).optional(),
    audience: z.enum(['staff', 'customer']).optional(),
    links: z.record(Ident, PageLink).optional(),
  }),
  block('timeline', { record: Ident, workflow: Ident, audience: z.enum(['staff', 'customer']).optional(), showNotes: z.boolean().optional() }),
  block('progress', { record: Ident, workflow: Ident, path: z.array(Screaming).min(2).max(8) }),
  block('welcome', {
    heading: z.string(),
    text: z.string().optional(),
    record: Ident.optional(),
    stats: z
      .array(z.strictObject({ label: z.string(), icon: IconName.optional(), entity: Pascal, filter: z.strictObject({ state: z.array(Screaming).optional() }).optional(), link: z.string().optional() }))
      .max(4)
      .optional(),
  }),
  block('procedureForm', {
    procedure: Ident,
    record: Ident.optional(),
    submitLabel: z.string().optional(),
    onSuccess: z.strictObject({ page: z.string().optional(), toast: z.string().optional() }).optional(),
  }),
  block('notifications', { limit: z.number().int().positive().optional() }),
]);
export type BlockSpec = z.infer<typeof BlockSchema>;

export const BlockRefSchema = z.strictObject({
  block: z.string(),
  span: Span.optional(),
  roles: RoleExpr.optional(),
  title: z.string().optional(),
});

/** A typed query param: a scalar, or an entity enum (`multiple`: a comma-separated list). */
export const QueryParamSchema = z.union([
  z.enum(['string', 'int', 'money', 'date', 'boolean']),
  z.strictObject({ of: z.string().regex(/^[A-Z][A-Za-z0-9]*\.[a-z][A-Za-z0-9]*$/, '"Entity.field"'), multiple: z.boolean().optional() }),
]);

const LoadSchema = z.union([
  z.strictObject({ entity: Pascal, source: z.enum(['api', 'public']).optional(), by: z.record(z.string(), z.string()), live: z.number().int().min(1).max(3600).optional() }),
  /** `detail: true` loads the whole record (relations, includes), not just the profile row. */
  z.strictObject({ principal: Pascal, detail: z.boolean().optional(), live: z.number().int().min(1).max(3600).optional() }),
]);

// ── views: a page's own markup (FORMAT.md §4.9; compiled by src/app/views) ─────

const ViewClass = z.string().regex(/^[^"'`\\{}\n\r]*$/, 'Tailwind classes only (no quotes, backticks, braces or line breaks)');
const ViewCondSchema = z.union([z.enum(['signedIn', 'signedOut']), PredicateSchema]);
const ClassIfSchema = z.array(z.strictObject({ when: ViewCondSchema, class: ViewClass }));
const ViewPath = z.string().regex(/^\$[A-Za-z][A-Za-z0-9_.]*$/, 'a $path, e.g. "$page.me" or "$s"');
const ViewEntitySourceSchema = z.strictObject({
  entity: Pascal,
  public: z.boolean().optional(),
  filter: z.strictObject({ state: z.array(Screaming).optional(), where: z.record(z.string(), z.unknown()).optional() }).optional(),
  sort: z.string().regex(/^[a-zA-Z0-9]+:(asc|desc)$/, '"field:asc" or "field:desc"').optional(),
  limit: z.number().int().min(1).max(100).optional(),
  range: z.strictObject({ from: z.string().optional(), days: z.number().int().min(1).max(366) }).optional(),
  period: z.enum(['today', '7d', '30d']).optional(),
  /** List params from data, e.g. `{ "guests": "$query.guests", "page": "$query.page" }` (an empty value is left out). */
  query: z.record(Ident, z.union([z.string(), z.number(), z.boolean()])).optional(),
});
/** Rows the server works out for this moment, not rows of a table: `dispatch.quote` prices each ride type for two points. */
const ViewReadSourceSchema = z.strictObject({
  read: z.string().regex(/^[a-z][A-Za-z0-9]*\.[a-z][A-Za-z0-9]*$/, '"capability.name", e.g. "dispatch.quote"'),
  input: z.record(Ident, z.union([z.string(), z.number(), z.boolean()])).optional(),
});
const ViewSourceSchema = z.union([ViewEntitySourceSchema, ViewReadSourceSchema]);
const ViewToSchema = z.union([
  z.string(),
  z.strictObject({ page: z.string(), params: z.record(z.string(), z.string()).optional(), query: z.record(z.string(), z.string()).optional(), next: z.boolean().optional() }),
]);
const RunActionSchema = z.union([
  z.strictObject({ procedure: Ident, record: ViewPath.optional() }),
  z.strictObject({ transition: z.string().regex(/^[a-z][A-Za-z0-9]*\.[a-z][A-Za-z0-9]*$/, '"workflow.action"'), record: ViewPath }),
]);
const FormActionSchema = z.union([
  z.strictObject({ auth: z.enum(['signIn', 'register']), registration: Ident.optional() }),
  RunActionSchema,
  /** A search form: its inputs become the target page's URL query (the page's declared `query`); `params` fill its path. */
  z.strictObject({ query: z.string(), params: z.record(z.string(), z.string()).optional() }),
]);
const ButtonActionSchema = z.union([
  z.enum(['submit', 'back', 'signOut', 'toggleTheme']),
  RunActionSchema,
  z.strictObject({ signInAs: ViewPath }),
  /** Put text into one of the form's inputs (a quick reply). */
  z.strictObject({ fill: Ident, text: z.string() }),
  /** V1: flip one of the page's `state` values (true ↔ false). */
  z.strictObject({ toggle: Ident }),
  /** V1: set some of the page's `state` values (literals, or a $path such as a row's id). */
  z.strictObject({ set: z.record(Ident, z.union([z.string(), z.number(), z.boolean(), z.null()])) }),
]);
const InitialSchema = z.record(Ident, z.union([z.string(), z.number(), z.boolean()]));
const OnDoneSchema = z.strictObject({ to: ViewToSchema.optional(), toast: z.string().optional() });

/** A widget's props (src/app/views/widgets.ts) as zod: how each kind of prop is written in the manifest. */
function widgetProps(props: Record<string, WidgetProp>, kids: z.ZodType): Record<string, z.ZodType> {
  const out: Record<string, z.ZodType> = {};
  for (const [name, p] of Object.entries(props)) {
    const k = p.kind;
    let t: z.ZodType;
    switch (k.k) {
      case 'lit':
        t =
          k.type === 'string'
            ? k.values
              ? z.enum(k.values as [string, ...string[]])
              : z.string()
            : k.type === 'number'
              ? z.number()
              : k.type === 'boolean'
                ? z.boolean()
                : k.type === 'strings'
                  ? z.array(z.string()).min(1)
                  : z.array(z.number()).min(1);
        break;
      case 'text':
      case 'rowText':
        t = z.string();
        break;
      case 'value':
      case 'rowValue':
        t = z.union([z.string(), z.number(), z.boolean(), z.null()]);
        break;
      case 'input':
        t = Ident;
        break;
      case 'source':
        t = ViewSourceSchema;
        break;
      case 'to':
      case 'rowTo':
        t = ViewToSchema;
        break;
      case 'run':
        t = RunActionSchema;
        break;
      case 'slot':
        t = kids;
        break;
      case 'items':
        t = z.array(z.strictObject(widgetProps(k.of, kids))).min(k.min ?? 0);
        break;
      case 'object':
        t = z.strictObject(widgetProps(k.of, kids));
        break;
      case 'record':
        // names to words, or to numbers (a limit per column)
        t = z.record(z.string(), z.union([z.string(), z.number()]));
        break;
      case 'table':
        t = z.array(z.union([z.record(z.string(), z.string()), z.array(z.string())]));
        break;
      case 'icon':
        t = IconName;
        break;
      case 'roles':
        t = RoleExpr;
        break;
      case 'field':
        t = Ident;
        break;
    }
    // presence is the compiler's to check (it names the missing prop and says what it is for); the schema checks shapes
    void p.required;
    out[name] = t.optional();
  }
  return out;
}

/** A field of a form that draws its own fields: the input, and what to say differently about it. */
const FieldOverrideSchema = z.strictObject({
  name: Ident,
  label: z.string().optional(),
  hint: z.string().optional(),
  type: z.enum(['text', 'textarea', 'select', 'pills', 'tel', 'url']).optional(),
  placeholder: z.string().optional(),
  rows: z.number().int().min(1).max(20).optional(),
  autoComplete: z.string().optional(),
  wide: z.boolean().optional(),
  /** V15: drawn (and sent) only while this holds */
  when: ViewCondSchema.optional(),
  /** V20: required only while this holds */
  requiredWhen: ViewCondSchema.optional(),
  /** V6/P28: a record picker's own condition on the rows it offers */
  where: z.record(Ident, z.union([z.string(), z.number(), z.boolean(), z.null(), z.array(z.union([z.string(), z.number()]))])).optional(),
});

export const ViewNodeSchema: z.ZodType<ViewNode> = z.lazy(() => {
  const kids = z.array(z.union([z.string(), ViewNodeSchema]));
  const base = {
    class: ViewClass.optional(),
    classIf: ClassIfSchema.optional(),
    when: ViewCondSchema.optional(),
    roles: RoleExpr.optional(),
    name: Ident.optional(),
    text: z.string().optional(),
    children: kids.optional(),
    /** V9: values worked out here, read inside as `$<name>` */
    let: z.record(Ident, ExprSchema).optional(),
  };
  return z.discriminatedUnion('el', [
    z.strictObject({ el: z.enum(HTML_TAGS), ...base, id: z.string().regex(/^[a-z][a-z0-9-]*$/).optional(), label: z.string().optional(), for: Ident.optional(), motion: z.enum(['reveal', 'stagger']).optional() }),
    z.strictObject({
      el: z.literal('img'),
      ...base,
      src: z.string(),
      alt: z.string().optional(),
      eager: z.boolean().optional(),
      /** The widest the image is drawn, in CSS px: a resizable photo (unsplash:<id>) then loads the size each screen needs. */
      width: z.number().int().min(16).max(4000).optional(),
    }),
    z.strictObject({ el: z.literal('a'), ...base, to: ViewToSchema.optional(), href: z.string().optional(), exact: z.boolean().optional(), newTab: z.boolean().optional(), label: z.string().optional() }),
    z.strictObject({ el: z.literal('icon'), ...base, icon: IconName, label: z.string().optional() }),
    z.strictObject({
      el: z.literal('each'),
      ...base,
      source: z.union([ViewSourceSchema, ViewPath]),
      as: Ident,
      groupBy: z.strictObject({ day: Ident }).optional(),
      tag: z.enum(['div', 'ul', 'ol', 'tbody', 'section', 'dl']).optional(),
      empty: kids.optional(),
      loading: kids.optional(),
      /** Refetch every N seconds while the tab is visible (no spinner on refetch). */
      live: z.number().int().min(1).max(600).optional(),
      /** Keep the list scrolled to its end as rows arrive (a message thread). */
      scroll: z.literal('end').optional(),
    }),
    z.strictObject({
      el: z.literal('stat'),
      ...base,
      source: z.union([ViewSourceSchema, z.literal('notifications')]),
      metric: z.string().regex(/^(total|(sum|avg)\.[a-zA-Z0-9]+)$/, 'total, sum.<field> or avg.<field>').optional(),
      hideZero: z.boolean().optional(),
    }),
    z.strictObject({
      el: z.literal('button'),
      ...base,
      action: ButtonActionSchema,
      pendingText: z.string().optional(),
      label: z.string().optional(),
      unavailable: z.enum(['hide', 'disable']).optional(),
      onDone: OnDoneSchema.optional(),
    }),
    z.strictObject({
      el: z.literal('form'),
      ...base,
      /** what submitting runs; or `create` (a new record of an entity) / `edit` (a record, "$page.task") — V2 */
      action: FormActionSchema.optional(),
      create: Pascal.optional(),
      edit: ViewPath.optional(),
      initial: InitialSchema.optional(),
      onDone: OnDoneSchema.optional(),
      /** With no children: which inputs it draws, in order (default: all of the action's), each a name or a field's props. */
      fields: z.array(z.union([Ident, FieldOverrideSchema])).min(1).optional(),
      /** With no children: the submit button's words (default: the action's label). */
      submit: z.string().optional(),
      /** With no children: one column (default) or two from sm up. */
      columns: z.union([z.literal(1), z.literal(2)]).optional(),
    }),
    z.strictObject({
      el: z.literal('input'),
      ...base,
      name: Ident,
      part: z.enum(['number', 'expiry', 'cvc', 'name']).optional(),
      type: z.enum(['text', 'email', 'password', 'tel', 'url', 'textarea', 'select', 'checkbox', 'number', 'date', 'datetime']).optional(),
      placeholder: z.string().optional(),
      autoComplete: z.string().optional(),
      rows: z.number().int().min(1).max(20).optional(),
      label: z.string().optional(),
    }),
    z.strictObject({
      el: z.literal('choice'),
      ...base,
      name: Ident,
      as: Ident,
      label: z.string().optional(),
      source: z.union([ViewSourceSchema, ViewPath]).optional(),
      /** Several values (checkboxes): the input holds a list. */
      multiple: z.boolean().optional(),
      option: z.strictObject({ class: ViewClass.optional(), classIf: ClassIfSchema.optional(), children: kids }),
    }),
    z.strictObject({ el: z.literal('error'), ...base }),
    z.strictObject({
      el: z.literal('wizard'),
      ...base,
      steps: z
        .array(
          z.strictObject({
            id: Ident,
            title: z.string(),
            skip: z.literal('signedIn').optional(),
            /** V14: taken only while this holds (a branch on earlier answers) */
            when: ViewCondSchema.optional(),
            run: FormActionSchema.optional(),
            class: ViewClass.optional(),
            /** V14: a create/edit wizard's step: the record's fields it asks for, drawn by the kit */
            fields: z.array(z.union([Ident, FieldOverrideSchema])).min(1).optional(),
            children: kids.optional(),
          }),
        )
        .min(2),
      header: kids.optional(),
      initial: InitialSchema.optional(),
      onDone: OnDoneSchema.optional(),
      /** V14: makes a new record of this entity (or changes `edit`) when its last step is done */
      create: Pascal.optional(),
      edit: ViewPath.optional(),
      /** V14: what was typed is kept in the browser until the wizard is done */
      draft: z.boolean().optional(),
      /** V14: the step is in the URL (`?step=details`) */
      param: Ident.optional(),
    }),
    z.strictObject({
      el: z.literal('menu'),
      ...base,
      kind: z.enum(['dropdown', 'drawer']).optional(),
      side: z.enum(['left', 'right']).optional(),
      label: z.string(),
      trigger: kids,
      panel: z.strictObject({ class: ViewClass.optional(), children: kids }),
    }),
    z.strictObject({ el: z.literal('block'), ...base, block: z.union([z.string(), BlockSchema]) }),
    // the kit's elements (src/app/views/widgets.ts): each widget's own props, its variant and per-part classes
    ...Object.entries(WIDGETS).map(([el, w]) =>
      z.strictObject({
        el: z.literal(el),
        ...base,
        variant: z.enum([...w.variants, ...Object.keys((w as { aliases?: Record<string, unknown> }).aliases ?? {})] as [string, ...string[]]).optional(),
        parts: z.partialRecord(z.enum(w.parts as [string, ...string[]]), ViewClass).optional(),
        ...widgetProps(w.props, kids),
      }),
    ),
    z.strictObject({
      el: z.literal('use'),
      view: Ident,
      /** The fragment's params: a $path (an alias inside it) or a literal (written into its strings as {@name}). */
      with: z.record(Ident, z.union([z.string(), z.number(), z.boolean()])).optional(),
      when: ViewCondSchema.optional(),
      roles: RoleExpr.optional(),
    }),
  ]);
}) as z.ZodType<ViewNode>;
export const ViewChildrenSchema = z.array(z.union([z.string(), ViewNodeSchema]));
const ChromeSchema = z.strictObject({
  /** the area's shape: where its navigation, account control and page title live (views/chrome-lint.ts FRAMES) */
  frame: z.enum(FRAME_IDS as [string, ...string[]]).optional(),
  class: ViewClass.optional(),
  main: ViewClass.optional(),
  header: ViewChildrenSchema.optional(),
  footer: ViewChildrenSchema.optional(),
});

const PageHeaderSchema = z.strictObject({
  eyebrow: z.string().optional(),
  subtitle: z.string().optional(),
  icon: IconName.optional(),
  actions: z.array(Cta.extend({ variant: z.enum(['primary', 'outline', 'ghost']).optional() })).max(3).optional(),
  breadcrumbs: z.boolean().optional(),
  hidden: z.boolean().optional(),
});
const AuthAsideSchema = z.strictObject({
  /** panel: a photo card beside the form; cover: a full-bleed photo with the form on a card. */
  style: z.enum(['panel', 'cover']).optional(),
  /** Where the photo card (panel) or the copy (cover) sits; the form takes the other side. */
  side: z.enum(['left', 'right']).optional(),
  image: ImageUrl,
  heading: z.string(),
  text: z.string().optional(),
  highlights: z.array(z.strictObject({ icon: IconName, title: z.string(), text: z.string().optional() })).max(4).optional(),
  quote: z.strictObject({ text: z.string(), author: z.string(), role: z.string().optional(), rating: z.number().int().min(1).max(5).optional() }).optional(),
});
export const PageLayout = z.enum(['default', 'wide', 'narrow', 'full', 'auth']);

export const PageSchema = z.strictObject({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  surface: Ident,
  path: z.string().startsWith('/'),
  title: z.string(),
  /** A view page: `wide` or `narrow` puts it in the design's page container (`design.page`); `auth` draws it bare. */
  layout: PageLayout.optional(),
  /** A view page: classes on its container (a grid gap, a background). */
  class: ViewClass.optional(),
  header: PageHeaderSchema.optional(),
  aside: AuthAsideSchema.optional(),
  roles: RoleExpr.optional(),
  load: z.record(Ident, LoadSchema).optional(),
  /** The URL query the page reads, typed: `{ "checkIn": "date", "guests": "int", "type": { "of": "Listing.placeType" } }`. */
  query: z.record(Ident, QueryParamSchema).optional(),
  /**
   * V1: what the page remembers while it is open, with each value's start (`{ "panel": "list", "open": false }`):
   * `$state.panel` in conditions and text; buttons `{ "toggle": "open" }` and `{ "set": { "panel": "map" } }`.
   */
  state: z.record(Ident, z.union([z.string(), z.number(), z.boolean(), z.null()])).optional(),
  /** Kit blocks on the 12-column grid… */
  content: z.array(z.union([BlockRefSchema, BlockSchema])).optional(),
  /** …or the page's own markup (a view tree, compiled into the app's code). One of the two. */
  view: ViewChildrenSchema.min(1).optional(),
});
export type PageSpec = z.infer<typeof PageSchema>;

const FlowStepSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    id: Ident,
    title: z.string(),
    kind: z.literal('choose'),
    input: Ident,
    source: z
      .strictObject({
        entity: Pascal,
        scope: z.literal('own').optional(),
        source: z.literal('public').optional(),
        title: z.string(),
        lines: z.array(z.string()).optional(),
        price: Ident.optional(),
        sort: z.string().optional(),
        default: z.record(z.string(), z.unknown()).optional(),
      })
      .optional(),
    options: z.literal('payment.methods').optional(),
    create: z.strictObject({ entity: Pascal, label: z.string() }).optional(),
  }),
  z.strictObject({
    id: Ident,
    title: z.string(),
    kind: z.literal('review'),
    fields: z
      .array(z.strictObject({ input: Ident, label: z.string(), type: z.enum(['string', 'text']).optional(), apply: z.literal('quote').optional() }))
      .optional(),
    submit: z.strictObject({ label: z.string() }),
  }),
  z.strictObject({
    id: Ident,
    title: z.string(),
    kind: z.literal('pay'),
    procedure: Ident,
    when: z.strictObject({ input: Ident, equals: z.string() }),
    skipLabel: z.string().optional(),
    testCards: z.boolean().optional(), // show the payment simulator's test cards (default true)
  }),
]);

export const FlowSchema = z.strictObject({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  surface: Ident,
  path: z.string().startsWith('/'),
  title: z.string(),
  roles: RoleExpr,
  header: PageHeaderSchema.optional(),
  binds: z.strictObject({ checkout: Ident }),
  steps: z.array(FlowStepSchema).min(1),
  onSuccess: z.strictObject({ redirect: PageLink, toast: z.string().optional() }),
});
export type FlowSpec = z.infer<typeof FlowSchema>;

const MenuItemSchema = z.strictObject({
  label: z.string(),
  page: z.string().optional(),
  href: z.string().optional(),
  icon: z.string().optional(),
  roles: RoleExpr.optional(),
  /** a count beside it: the rows of an entity in some states, or "unread" (the signed-in user's unread notifications) */
  badge: z.union([z.strictObject({ entity: Pascal, states: z.array(Screaming).min(1) }), z.literal('unread'), z.literal('chat')]).optional(),
});

const NavLinkSchema = z.strictObject({ label: z.string(), page: z.string(), query: z.record(z.string(), z.string()).optional(), icon: IconName.optional() });

const Hex = z.string().regex(/^#(?:[0-9a-fA-F]{3}){1,2}$/, 'a hex colour such as #1a1a1a');
const Palette = z.strictObject({
  background: Hex,
  foreground: Hex,
  primary: Hex,
  primaryForeground: Hex.optional(),
  card: Hex.optional(),
  muted: Hex.optional(),
  mutedForeground: Hex.optional(),
  accent: Hex.optional(),
  border: Hex.optional(),
});

/**
 * The design system, compiled into the app's own stylesheet (web/src/app-gen/design.css) and layout
 * choices. Every key is optional; what is left out keeps the kit's default look.
 */
/**
 * App-wide defaults for each kit element, under every use's own props: its variant, its literal props (size, tone…),
 * and classes on its root and parts. A use's variant and props win; classes add up (the use's last).
 */
const ElementPresetsSchema = z.strictObject(
  Object.fromEntries(
    Object.entries(WIDGETS).map(([el, w]) => {
      const lits = Object.fromEntries(Object.entries(w.props).filter(([, p]) => p.kind.k === 'lit'));
      const preset = z.strictObject({
        variant: z.enum([...w.variants, ...Object.keys((w as { aliases?: Record<string, unknown> }).aliases ?? {})] as unknown as [string, ...string[]]).optional(),
        parts: z.partialRecord(z.enum(w.parts as unknown as [string, ...string[]]), ViewClass).optional(),
        class: ViewClass.optional(),
        ...widgetProps(lits, z.never()),
      });
      return [el, preset.optional()];
    }),
  ),
);

export const DesignSchema = z.strictObject({
  colors: Palette.extend({ dark: Palette.optional() }).optional(),
  typography: z
    .strictObject({
      heading: z.enum(FONT_KEYS).optional(),
      body: z.enum(FONT_KEYS).optional(),
      headingWeight: z.union([z.literal(300), z.literal(400), z.literal(500), z.literal(600), z.literal(700)]).optional(),
      headingCase: z.enum(['normal', 'upper']).optional(),
      headingTracking: z.enum(['tight', 'normal', 'wide']).optional(),
      labels: z.enum(['normal', 'upper']).optional(),
      scale: z.enum(['standard', 'large']).optional(),
    })
    .optional(),
  shape: z
    .strictObject({
      corners: z.enum(['square', 'rounded']).optional(),
      /** How round every corner is (cards, fields, popovers, the kit's elements): none, sm, md, lg, xl. Unset: 0.625rem. */
      radius: z.enum(['none', 'sm', 'md', 'lg', 'xl']).optional(),
      buttons: z.enum(['square', 'rounded', 'pill']).optional(),
      /** none: flat; soft: the kit's blurred shadows (the default); crisp: hard offset shadows in the ink; deep: long, layered ones. */
      shadows: z.enum(['none', 'soft', 'crisp', 'deep']).optional(),
    })
    .optional(),
  spacing: z.enum(['compact', 'comfortable', 'airy']).optional(),
  /**
   * What a chosen thing is filled with in every element (a selected day, the current page, an active tab, a checked chip):
   * ink (the default: the text colour), primary (the brand colour) or tint (a soft wash of the brand colour with brand words).
   */
  emphasis: z.enum(['ink', 'primary', 'tint']).optional(),
  /** How tight the inside of the kit's elements is: rows, cells and padding in tables, calendars, schedules and lists. */
  density: z.enum(['compact', 'comfortable', 'spacious']).optional(),
  header: z.strictObject({ layout: z.enum(['classic', 'centered']).optional(), logo: z.enum(['mark', 'wordmark']).optional() }).optional(),
  footer: z.strictObject({ tone: z.enum(['light', 'dark']).optional() }).optional(),
  productCard: z.strictObject({ style: z.enum(['standard', 'minimal']).optional(), image: z.enum(['square', 'portrait']).optional() }).optional(),
  sections: z.strictObject({ align: z.enum(['left', 'center']).optional() }).optional(),
  /** nav: the menu down the side or across the top; sidebar: light or dark (colours whichever bar is used). */
  console: z.strictObject({ nav: z.enum(['sidebar', 'topbar']).optional(), sidebar: z.enum(['light', 'dark']).optional() }).optional(),
  account: z.strictObject({ nav: z.enum(['sidebar', 'tabs']).optional() }).optional(),
  /**
   * The app's own habits for the small parts every app has, so two apps don't share them (FORMAT.md §4.7): what the last
   * tab of a tabBar is, how the brand's mark is drawn, where a form's buttons sit, how a page heading's way back is
   * drawn, and what the small print's © line says. Unset: the kit's own.
   */
  house: z
    .strictObject({
      tabMore: z.enum(['more', 'menu', 'scroll', 'account']).optional(),
      brandMark: z.enum(['tile', 'circle', 'outline', 'bare', 'none']).optional(),
      formActions: z.enum(['end', 'start', 'full', 'split', 'bar']).optional(),
      back: z.enum(['link', 'crumb', 'button', 'chip']).optional(),
      smallPrint: z.enum(['standard', 'plain', 'bare', 'split']).optional(),
    })
    .optional(),
  /**
   * Named class strings, used in any view class as `@name` ("class": "@eyebrow mt-2"): a look written once and
   * reused, so pages say what a thing is and the design says how it looks. A style may use other styles.
   */
  styles: z.record(z.string().regex(/^[a-z][A-Za-z0-9]*$/, 'a style name is camelCase letters and digits'), z.string()).optional(),
  /** Each kit element's look for the whole app (see ElementPresetsSchema). */
  elements: ElementPresetsSchema.optional(),
  /** The page container of a view page with `layout: "wide"` or `"narrow"` (its width, gutters and padding). */
  page: z.strictObject({ wide: ViewClass.optional(), narrow: ViewClass.optional() }).optional(),
  /** Raw CSS appended to the compiled design.css (keyframes, textures — what classes can't say). */
  customCss: z.union([z.string(), z.array(z.string())]).optional(),
});

export const FrontendSchema = z.strictObject({
  theme: z.strictObject({
    preset: z.enum(['default', 'modern-minimal', 'violet-bloom', 'nature', 'graphite', 'bold-tech']),
    font: z.enum([...FONT_KEYS, 'system']),
    mode: z.enum(['light', 'dark', 'system']).optional(),
    radius: z.enum(['sm', 'md', 'lg', 'xl']).optional(),
  }),
  brand: z.strictObject({ name: z.string(), tagline: z.string().optional(), logoUrl: z.string().optional(), logoIcon: IconName.optional() }),
  design: DesignSchema.optional(),
  auth: z.strictObject({
    signInPage: z.string(),
    registerPage: z.string().optional(),
    landing: z.record(z.string(), z.string()),
    /**
     * No sign-in: the app opens already signed in as the seeded person of this role — a private one-person tool on a
     * trusted device. The sign-in page only forwards; there is no sign-up, no invitation and no sign-out.
     */
    auto: z.string().regex(/^[A-Z][A-Z0-9_]*$/).optional(),
    demoAccounts: z
      .array(z.strictObject({ label: z.string(), email: z.string(), password: z.string(), icon: IconName.optional(), description: z.string().optional() }))
      .optional(),
  }),
  /**
   * V16: the automatic back office at /console (every entity: list, record, edit, bulk, import, export, trash, history),
   * with no pages written for it. On by default in an app with `backend.auth`; `false` leaves it out; `{ "roles": … }`
   * says who uses it (default: the account admins, or a workspace's managers in a workspace app).
   */
  console: z.union([z.boolean(), z.strictObject({ roles: z.union([z.string(), z.array(z.string())]).optional() })]).optional(),
  surfaces: z.record(
    Ident,
    z.strictObject({
      layout: z.enum(['storefront', 'account', 'console']),
      access: z.union([z.literal('public'), RoleExpr]),
      basePath: z.string().startsWith('/'),
      home: z.string(),
      menu: z.string().optional(),
      canvas: z.enum(['plain', 'tinted']).optional(),
      /** The surface's own header and footer (view trees) instead of the kit's chrome. */
      chrome: ChromeSchema.optional(),
    }),
  ),
  navbar: z.strictObject({
    links: z.array(NavLinkSchema).optional(),
    announcement: z.strictObject({ text: z.string(), icon: IconName.optional(), link: Cta.optional() }).optional(),
    categories: z
      .strictObject({ entity: Pascal, title: Ident, link: PageLink, sort: z.string().optional(), label: z.string().optional(), image: Ident.optional() })
      .optional(),
    search: z.strictObject({ page: z.string(), param: Ident, placeholder: z.string().optional() }).optional(),
    cart: z.strictObject({ page: z.string() }).optional(),
    notifications: z.strictObject({ roles: RoleExpr, page: z.string() }).optional(),
    account: z.strictObject({
      signedOut: z.array(NavLinkSchema),
      byRole: z.record(z.string(), z.array(NavLinkSchema)),
    }),
  }),
  footer: z
    .strictObject({
      note: z.string().optional(),
      about: z.string().optional(),
      columns: z.array(z.strictObject({ title: z.string(), links: z.array(NavLinkSchema) })).optional(),
      social: z.array(z.strictObject({ network: z.enum(['instagram', 'facebook', 'x', 'youtube', 'linkedin']), href: z.string().url() })).optional(),
      payments: z.array(z.enum(['visa', 'mastercard', 'amex', 'paypal', 'applepay', 'googlepay'])).optional(),
      trust: z.array(Perk).max(4).optional(),
    })
    .optional(),
  menus: z.record(Ident, z.array(z.strictObject({ label: z.string(), roles: RoleExpr.optional(), items: z.array(MenuItemSchema).min(1) }))),
  blocks: z.record(z.string(), BlockSchema).optional(),
  pages: z.array(PageSchema).min(1),
  flows: z.array(FlowSchema).optional(),
  /** Named view fragments, included with { "el": "use", "view": "<name>" }. */
  /** Fragments: a list of nodes, or `{ params, children }` (children checked at each use, once the params are in). */
  views: z
    .record(
      Ident,
      z.union([
        ViewChildrenSchema.min(1),
        z.strictObject({
          params: z.record(Ident, z.strictObject({ default: z.union([z.string(), z.number(), z.boolean()]).optional() })),
          children: z.array(z.unknown()).min(1),
        }),
      ]),
    )
    .optional(),
  /** The 404 page's own markup (inside the public surface's chrome). */
  notFound: ViewChildrenSchema.min(1).optional(),
  /** Overrides of the kit's words, by key (docs/app-spec/TEXT.md); checked by src/app/text.ts. */
  text: z.record(z.string(), z.union([z.string(), z.record(z.string(), z.string())])).optional(),
  labels: z
    .strictObject({
      entities: z.record(Pascal, z.strictObject({ name: z.string(), plural: z.string(), icon: IconName.optional() })).optional(),
      states: z
        .record(Ident, z.record(Screaming, z.strictObject({ text: z.string(), tone: Tone, customerText: z.string().optional(), icon: IconName.optional() })))
        .optional(),
      enums: z.record(z.string(), z.record(Screaming, z.strictObject({ text: z.string().optional(), tone: Tone.optional(), icon: IconName.optional() }))).optional(),
      bands: z.record(z.string(), z.array(z.strictObject({ lt: z.number().optional(), text: z.string(), tone: Tone }))).optional(),
      fields: z.record(z.string(), z.string()).optional(),
      /** A field's icon, by "Entity.field": what a featureList (amenities, perks) shows beside its label. */
      icons: z.record(z.string(), IconName).optional(),
      formats: z
        .record(
          z.string(),
          z.strictObject({
            rating: z.strictObject({ scale: z.number().int().positive() }).optional(),
            image: z.strictObject({ size: z.enum(['xs', 'sm', 'md', 'lg']).optional(), shape: z.enum(['square', 'circle']).optional() }).optional(),
            avatar: z.boolean().optional(),
          }),
        )
        .optional(),
    })
    .optional(),
});
export type FrontendSpec = z.infer<typeof FrontendSchema>;

export const ManifestSchema = z.strictObject({
  $schema: z.string().optional(),
  version: z.literal(2),
  app: z.strictObject({
    name: z.string().regex(/^[a-z][a-z0-9]*$/, 'one lowercase word (letters/digits)'),
    title: z.string(),
    description: z.string().optional(),
    currency: z.string().regex(/^[A-Z]{3}$/).default('USD'),
    /**
     * S9: money is kept as whole minor units (cents) in a 32-bit column — up to 21,474,836.47 in a two-decimal
     * currency. `"int64"` keeps it in 64 bits instead (up to about 90 trillion) for an app whose amounts are larger.
     */
    money: z.enum(['int', 'int64']).optional(),
    locale: z.string().optional(),
    timezone: z.string().optional(),
    dev: z.strictObject({ webPort: z.number().int(), apiPort: z.number().int() }).optional(),
  }),
  backend: BackendSchema,
  frontend: FrontendSchema,
});
export type ManifestSpec = z.infer<typeof ManifestSchema>;

/**
 * The data part of a manifest (`app:check --scope data`): app and backend, the frontend not yet
 * written. Studio's Spec stage checks the data model and workflows before any screen exists.
 */
export const DataManifestSchema = ManifestSchema.omit({ frontend: true }).extend({ frontend: z.unknown().optional() });

// ── workflow files ─────────────────────────────────────────────────────────────

export type InputField =
  | { type: 'string' | 'text'; required?: boolean; min?: number; max?: number; pattern?: string; label?: string; default?: string }
  | { type: 'int' | 'money'; required?: boolean; min?: number; max?: number; label?: string; default?: number }
  | { type: 'boolean'; label?: string; default?: boolean }
  | { type: 'date' | 'datetime'; required?: boolean; label?: string }
  | { type: 'enum'; values: string[]; required?: boolean; label?: string; default?: string }
  | { type: 'enumOf'; of: string; required?: boolean; label?: string; default?: string }
  | { type: 'ref'; entity: string; where?: Predicate; required?: boolean; label?: string }
  | { type: 'lines'; from: string; quantity: { min?: number; max: Expr }; min?: number; max?: number; display?: string[]; label?: string }
  | { type: 'card'; label?: string };

export const InputFieldSchema: z.ZodType<InputField> = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.enum(['string', 'text']),
    required: z.boolean().optional(),
    min: z.number().int().optional(),
    max: z.number().int().optional(),
    pattern: z.string().optional(),
    label: z.string().optional(),
    default: z.string().optional(),
  }),
  z.strictObject({
    type: z.enum(['int', 'money']),
    required: z.boolean().optional(),
    min: z.number().int().optional(),
    max: z.number().int().optional(),
    label: z.string().optional(),
    default: z.number().int().optional(),
  }),
  z.strictObject({ type: z.literal('boolean'), label: z.string().optional(), default: z.boolean().optional() }),
  z.strictObject({ type: z.enum(['date', 'datetime']), required: z.boolean().optional(), label: z.string().optional() }),
  z.strictObject({
    type: z.literal('enum'),
    values: z.array(Screaming).min(1),
    required: z.boolean().optional(),
    label: z.string().optional(),
    default: Screaming.optional(),
  }),
  z.strictObject({
    type: z.literal('enumOf'),
    of: z.string().regex(/^[A-Z][A-Za-z0-9]*\.[a-z][A-Za-z0-9]*$/),
    required: z.boolean().optional(),
    label: z.string().optional(),
    default: Screaming.optional(),
  }),
  z.strictObject({
    type: z.literal('ref'),
    entity: Pascal,
    where: PredicateSchema.optional(),
    required: z.boolean().optional(),
    label: z.string().optional(),
  }),
  z.strictObject({
    type: z.literal('lines'),
    from: z.string(),
    quantity: z.strictObject({ min: z.number().int().optional(), max: ExprSchema }),
    min: z.number().int().optional(),
    max: z.number().int().optional(),
    display: z.array(z.string()).optional(),
    label: z.string().optional(),
  }),
  z.strictObject({ type: z.literal('card'), label: z.string().optional() }),
]) as z.ZodType<InputField>;

const PreSchema = z.strictObject({
  requireNote: z.union([z.literal(true), z.string()]).optional(),
  requireFields: z.array(Ident).optional(),
  where: z.array(z.strictObject({ test: PredicateSchema, message: z.string(), status: Status.optional() })).optional(),
  exists: z.array(z.strictObject({ entity: Pascal, where: PredicateSchema, message: z.string(), status: Status.optional() })).optional(),
  notExists: z
    .array(z.strictObject({ entity: Pascal, where: PredicateSchema, message: z.string(), status: Status.optional() }))
    .optional(),
  within: z.array(z.strictObject({ since: z.string(), for: Duration, message: z.string(), status: Status.optional() })).optional(),
});
export type PreSpec = z.infer<typeof PreSchema>;

export const TransitionSchema = z.strictObject({
  action: Ident,
  label: z.string().optional(),
  /** the state(s) it starts from; `"*"` (L11): any state that isn't final (and isn't the one it goes to) */
  from: z.union([Screaming, z.literal('*'), z.array(Screaming).min(1)]),
  to: Screaming,
  roles: RoleExpr,
  input: z.record(Ident, InputFieldSchema).optional(),
  pre: PreSchema.optional(),
  effects: z.array(StepSchema).optional(),
  /**
   * Moves the record by itself once a moment has passed: `since` a date field plus `after` (`P2D`, `P1M`), or `at` a
   * date field plus `after` or less `before` (T2: "two hours after it starts", "a day before it is due").
   */
  timeout: z
    .strictObject({ after: Duration.optional(), before: Duration.optional(), since: Ident.optional(), at: Ident.optional(), where: PredicateSchema.optional() })
    .refine((t) => !!t.since !== !!t.at, 'a timeout counts from `since` (a date field, with `after`) or happens `at` a date field (with `after` or `before`)')
    .refine((t) => !(t.after && t.before), '`after` or `before`, not both')
    .refine((t) => !t.since || !!t.after, 'a timeout `since` a moment says how long `after` it fires')
    .optional(),
  ui: z.strictObject({ confirm: z.string().optional(), successToast: z.string().optional(), danger: z.boolean().optional(), noteLabel: z.string().optional() }).optional(),
  /** The ids of the app's written-down rules this carries out (Studio traces each rule to what does it). */
  implements: z.array(z.string()).optional(),
});
export type TransitionSpec = z.infer<typeof TransitionSchema>;

export const ProcedureSchema = z.strictObject({
  name: Ident,
  label: z.string(),
  subject: Pascal.optional(),
  roles: RoleExpr,
  when: z.array(Screaming).optional(),
  input: z.record(Ident, InputFieldSchema).optional(),
  pre: PreSchema.omit({ requireNote: true, requireFields: true }).optional(),
  /** Either steps, or the name of a checked module in specs/<app>/code/api (for what steps can't say). */
  steps: z.array(StepSchema).min(1).optional(),
  code: Ident.optional(),
  returns: z.record(Ident, ExprSchema).optional(),
  /** L9: the same `Idempotency-Key` header (a retry, a double click) gets the first answer back instead of doing it twice. */
  idempotent: z.boolean().optional(),
  ui: z.strictObject({ confirm: z.string().optional(), successToast: z.string().optional(), danger: z.boolean().optional() }).optional(),
  implements: z.array(z.string()).optional(),
});
export type ProcedureSpec = z.infer<typeof ProcedureSchema>;

/**
 * Named step lists, used as `{ "use": "<name>" }`. With `params`, its steps are written with `{@param}` placeholders
 * and checked at each use, once `with` has filled them in.
 */
export const ParamStepsSchema = z.strictObject({
  params: z.record(Ident, z.strictObject({ default: z.unknown().optional(), doc: z.string().optional() })),
  steps: z.array(z.unknown()).min(1),
});
export type ParamSteps = z.infer<typeof ParamStepsSchema>;
const Fragments = z.record(Ident, z.union([z.array(StepSchema).min(1), ParamStepsSchema]));

const StateMachineFileSchema = z.strictObject({
  $schema: z.string().optional(),
  kind: z.literal('stateMachine'),
  name: Ident,
  label: z.string().optional(),
  subject: Pascal,
  /**
   * D15: a second machine on the same entity (payment beside fulfilment) moves this enum field of it instead of
   * `state`; its states are the field's values, its initial state the field's default.
   */
  field: Ident.optional(),
  initial: Screaming,
  states: z.array(Screaming).min(2),
  final: z.array(Screaming).optional(),
  transitions: z.array(TransitionSchema).min(1),
  procedures: z.array(ProcedureSchema).optional(),
  fragments: Fragments.optional(),
});
export type StateMachineSpec = z.infer<typeof StateMachineFileSchema>;

const ProceduresFileSchema = z.strictObject({
  $schema: z.string().optional(),
  kind: z.literal('procedures'),
  procedures: z.array(ProcedureSchema).min(1),
  fragments: Fragments.optional(),
});
const FragmentsFileSchema = z.strictObject({ $schema: z.string().optional(), kind: z.literal('fragments'), fragments: Fragments });

const F = Ident; // a field name on the mapped entity
export const CheckoutFileSchema = z.strictObject({
  $schema: z.string().optional(),
  kind: z.literal('checkout'),
  name: Ident,
  label: z.string().optional(),
  roles: RoleExpr,
  pre: PreSchema.omit({ requireNote: true, requireFields: true }).optional(),
  catalog: z.strictObject({
    variant: z.strictObject({ entity: Pascal, product: F, price: F, stock: F, active: F, sku: F, label: F, image: F.optional() }),
    product: z.strictObject({ title: F, states: z.array(Screaming).min(1), image: F.optional() }),
  }),
  limits: z.strictObject({ maxLines: z.number().int().positive(), maxQuantityPerLine: z.number().int().positive() }),
  address: z.strictObject({ entity: Pascal, owner: F }),
  shipping: z.strictObject({ entity: Pascal, price: F, freeOver: F.optional(), active: F }),
  coupon: z
    .strictObject({
      entity: Pascal,
      code: F,
      active: F,
      kind: F,
      percent: z.strictObject({ value: Screaming, field: F }),
      fixed: z.strictObject({ value: Screaming, field: F }),
      minSubtotal: F.optional(),
      startsAt: F.optional(),
      endsAt: F.optional(),
      maxUses: F.optional(),
      usedCount: F,
      maxUsesPerCustomer: F.optional(),
      activeOrderStates: z.array(Screaming).min(1),
    })
    .optional(),
  tax: z.strictObject({ rateBps: ExprSchema, base: z.enum(['subtotalMinusDiscount', 'subtotalMinusDiscountPlusShipping']) }),
  payment: z.strictObject({
    methods: z.record(Screaming, z.strictObject({ label: z.string(), maxTotalCents: ExprSchema.optional() })),
    record: z.strictObject({ entity: Pascal, order: F, customer: F.optional(), method: F, amount: F }),
  }),
  order: z.strictObject({
    entity: Pascal,
    customer: F,
    placedAt: F,
    idempotencyKey: F,
    shippingMethod: F,
    coupon: F.optional(),
    couponCode: F.optional(),
    paymentMethod: F,
    note: F.optional(),
    totals: z.strictObject({ subtotal: F, discount: F, shipping: F, tax: F, total: F }),
    counts: z.strictObject({ lines: F, units: F }).optional(),
    addressSnapshot: z.record(F, F),
  }),
  line: z.strictObject({
    entity: Pascal,
    order: F,
    variant: F,
    quantity: F,
    unitPrice: F,
    lineTotal: F,
    snapshot: z.record(F, ExprSchema).optional(),
  }),
  stock: z.strictObject({
    ledger: z
      .strictObject({ entity: Pascal, variant: F, quantity: F, balanceAfter: F, set: z.record(F, ExprSchema).optional() })
      .optional(),
    onLine: z.array(StepSchema).optional(),
  }),
  after: z.array(StepSchema).optional(),
});
export type CheckoutSpec = z.infer<typeof CheckoutFileSchema>;

export const RegistrationFileSchema = z.strictObject({
  $schema: z.string().optional(),
  kind: z.literal('registration'),
  name: Ident,
  /** With several registrations: the one `POST /<app>/account/register` uses (otherwise the first file's). */
  default: z.boolean().optional(),
  role: Screaming,
  principal: Pascal,
  userField: Ident,
  email: Ident,
  password: z.strictObject({ minLength: z.number().int().min(6) }),
  fields: z.record(
    Ident,
    z.strictObject({ required: z.boolean().optional(), max: z.number().int().optional(), user: z.enum(['firstName', 'lastName']).optional() }),
  ),
  after: z.array(StepSchema).optional(),
});
export type RegistrationSpec = z.infer<typeof RegistrationFileSchema>;

/**
 * The stay capability: date-range bookings of a resource priced per night (FORMAT.md §5.8). It maps the app's own
 * entities — the resource, its per-night holds (one row per booked or blocked night) and optional custom prices.
 */
export const StayFileSchema = z.strictObject({
  $schema: z.string().optional(),
  kind: z.literal('stay'),
  name: Ident,
  resource: z.strictObject({
    entity: Pascal,
    /** workflow states that take bookings */
    states: z.array(Screaming).optional(),
    price: Ident,
    weekendPrice: Ident.optional(),
    cleaningFee: Ident.optional(),
    extraGuest: z.strictObject({ fee: Ident, after: Ident }).optional(),
    maxGuests: Ident.optional(),
    minNights: Ident.optional(),
    maxNights: Ident.optional(),
    advanceDays: Ident.optional(),
    prepNights: Ident.optional(),
    windowMonths: Ident.optional(),
    weeklyDiscount: Ident.optional(),
    monthlyDiscount: Ident.optional(),
    instant: Ident.optional(),
  }),
  holds: z.strictObject({
    entity: Pascal,
    resource: Ident,
    date: Ident,
    kind: Ident,
    booking: Ident,
    /** fields of the booking the owner's calendar shows on its run of nights (the guest's name, their photo) */
    bookingLabel: Ident.optional(),
    bookingImage: Ident.optional(),
  }),
  prices: z.strictObject({ entity: Pascal, resource: Ident, date: Ident, price: Ident }).optional(),
  fees: z.strictObject({ guestBps: ExprSchema.optional(), hostBps: ExprSchema.optional(), taxBps: ExprSchema.optional() }).optional(),
});
export type StaySpec = z.infer<typeof StayFileSchema>;

/** A pair of int columns holding a place, in degrees × 1,000,000. */
const LatLng = z.tuple([Ident, Ident]);

/**
 * On-demand dispatch (`kind: "dispatch"`, FORMAT.md §5.9): a request is offered to the nearest free provider, for a few
 * seconds at a time, until one accepts. Offers are ordinary rows with their own state machine.
 */
export const DispatchFileSchema = z.strictObject({
  $schema: z.string().optional(),
  kind: z.literal('dispatch'),
  name: Ident,
  request: z.strictObject({
    entity: Pascal,
    tier: Ident.optional(),
    pickup: LatLng,
    dropoff: LatLng,
    provider: Ident,
    /** The state that means "looking for someone". */
    searching: Screaming,
    /** The date field matching started from. */
    since: Ident,
    /** The transition (run by the system) when nobody could be found in time. */
    noneFound: Ident,
    /** States in which the provider is carrying the request: the arrival time is then to the drop-off. */
    onboard: z.array(Screaming).optional(),
    /** The requester's "what I'm on now" link, freed when the request ends. */
    requester: z.strictObject({ entity: Pascal, slot: Ident }).optional(),
  }),
  provider: z.strictObject({
    entity: Pascal,
    tier: Ident.optional(),
    position: z.strictObject({ lat: Ident, lng: Ident, seenAt: Ident, heading: Ident.optional() }),
    /** The provider's "what I'm on now" link: only someone with nothing here is offered work. */
    slot: Ident,
    /** The states in which a provider can be offered work. */
    states: z.array(Screaming).min(1),
    /** A yes/no field marking the demo's simulated providers. */
    simulated: Ident.optional(),
  }),
  offer: z.strictObject({
    entity: Pascal,
    request: Ident,
    provider: Ident,
    expiresAt: Ident,
    /** The state of an offer still waiting for an answer. */
    pending: Screaming,
    /** The transition (run by the system) when an offer runs out or its request has ended. */
    expire: Ident,
    /** The request's fields copied onto the offer, so a provider can read them before accepting: { offer field: request field }. */
    copy: z.record(Ident, Ident).optional(),
  }),
  tier: z.strictObject({ entity: Pascal, base: Ident, perKm: Ident, perMin: Ident, minimum: Ident, active: Ident.optional() }),
  match: z
    .strictObject({
      offerFor: Duration.optional(),
      /** How many of the nearest providers get it at once; the first to accept takes it. */
      batch: z.number().int().min(1).max(5).optional(),
      radiusM: z.tuple([z.number().int().min(100), z.number().int().min(100)]).optional(),
      widenEvery: Duration.optional(),
      staleAfter: Duration.optional(),
      giveUpAfter: Duration.optional(),
    })
    .optional(),
  travel: z.strictObject({ roadFactorPct: z.number().int().min(100).max(300).optional(), speedKph: z.number().int().min(1).max(200).optional() }).optional(),
  /** Where the demo data goes: the city's centre, in degrees, and the places people can search for. */
  demo: z
    .strictObject({
      center: z.tuple([z.number(), z.number()]),
      places: z.array(z.strictObject({ name: z.string(), address: z.string(), lat: z.number(), lng: z.number() })).optional(),
    })
    .optional(),
  /** Demo only (off unless APP_DISPATCH_SIM=on): the actions a simulated provider takes, in order. */
  simulate: z.strictObject({ accept: Ident, arrive: Ident, start: Ident, complete: Ident }).optional(),
});
export type DispatchSpec = z.infer<typeof DispatchFileSchema>;

/**
 * Small checked TypeScript modules, for what the language can't express (FORMAT.md §5.10). Each is declared here with
 * what it takes and gives, so everything that uses it is still checked by the compiler.
 */
export const CodeFileSchema = z.strictObject({
  $schema: z.string().optional(),
  kind: z.literal('code'),
  name: Ident,
  functions: z.array(z.strictObject({ name: Ident, file: Ident, args: z.array(z.enum(['int', 'money', 'string', 'boolean', 'date', 'datetime'])), returns: z.enum(['int', 'money', 'string', 'boolean', 'date', 'datetime']), why: z.string().min(1) })).optional(),
});
export type CodeSpec = z.infer<typeof CodeFileSchema>;

/**
 * T1: steps the app runs by itself on a timetable, as the system: `every` is "day at 09:00", "hour", "hour at :15",
 * "week on mon at 08:30", "month on 1 at 06:00", "15 minutes", or a five-part cron ("0 9 * * 1-5"), in the app's
 * time zone. Each due time runs once, even with several servers; one missed while the app was down runs on start.
 */
export const ScheduleFileSchema = z.strictObject({
  $schema: z.string().optional(),
  kind: z.literal('schedule'),
  name: Ident,
  every: z.string().min(3),
  steps: z.array(StepSchema).min(1),
  fragments: z.record(Ident, z.array(StepSchema)).optional(),
});
export type ScheduleSpec = z.infer<typeof ScheduleFileSchema>;

/**
 * P2: work too long for one request (recalculating thousands of rows, a bulk change): queued by an `enqueue` step,
 * run in the background a batch at a time (each batch its own transaction), with its progress readable as it goes.
 * `each` names the rows it walks; `do` runs for each, as `$item`; the job's own inputs are `$input`.
 */
export const JobFileSchema = z.strictObject({
  $schema: z.string().optional(),
  kind: z.literal('job'),
  name: Ident,
  label: z.string().optional(),
  input: z.record(Ident, InputFieldSchema).optional(),
  each: z.strictObject({ entity: Pascal, where: PredicateSchema.optional() }),
  as: Ident.optional(),
  do: z.array(StepSchema).min(1),
  /** rows per transaction (default 100) */
  batch: z.number().int().min(1).max(500).optional(),
  /** who may start it with an HTTP call (besides an `enqueue` step) */
  roles: RoleExpr.optional(),
});
export type JobSpec = z.infer<typeof JobFileSchema>;

export const WorkflowFileSchema = z.discriminatedUnion('kind', [
  StateMachineFileSchema,
  ProceduresFileSchema,
  FragmentsFileSchema,
  CheckoutFileSchema,
  RegistrationFileSchema,
  StayFileSchema,
  DispatchFileSchema,
  CodeFileSchema,
  ScheduleFileSchema,
  JobFileSchema,
]);
export type WorkflowFile = z.infer<typeof WorkflowFileSchema>;

// ── seed files ─────────────────────────────────────────────────────────────────

export const SeedUsersSchema = z.strictObject({
  $schema: z.string().optional(),
  users: z.array(
    z.strictObject({
      email: z.string().email(),
      password: z.string().min(6),
      firstName: z.string(),
      lastName: z.string(),
      role: Screaming,
      /** A1: the workspaces this account belongs to (a catalog row's key) and its role in each */
      workspaces: z.record(z.string(), Screaming).optional(),
    }),
  ),
});

export const SeedCatalogSchema = z.record(z.string(), z.unknown());

export const ScenarioStepSchema = z.strictObject({
  at: z
    .string()
    .regex(/^(now)?([+-]\d+[dhm])*(@\d{1,2}:\d{2})?$/, '"now", an offset such as "-3d+2h", optionally at a local clock time ("-3d@19:00")')
    .optional(),
  as: z.string().optional(),
  do: z.string(),
  on: z.string().optional(),
  with: z.record(z.string(), z.unknown()).optional(),
  /** The same step once per item, each item's values over `with` (a listing's photos, a host's rooms). */
  each: z.array(z.record(z.string(), z.unknown())).min(1).optional(),
  save: Ident.optional(),
  expect: z.number().int().optional(),
  note: z.string().optional(),
});
export const SeedScenariosSchema = z.strictObject({
  $schema: z.string().optional(),
  scenarios: z.array(z.strictObject({ name: z.string(), steps: z.array(ScenarioStepSchema).min(1) })),
});
export type ScenarioStep = z.infer<typeof ScenarioStepSchema>;

/** A value a test expects: `$alias.path` compared with what the step returned (FORMAT.md §13). */
const AcceptanceCheck = z
  .strictObject({
    path: z.string().regex(/^\$[a-zA-Z][a-zA-Z0-9]*(\.[a-zA-Z0-9_]+)*$/, 'a saved value, as "$alias.path"'),
    equals: z.unknown().optional(),
    ne: z.unknown().optional(),
    gt: z.number().optional(),
    gte: z.number().optional(),
    lt: z.number().optional(),
    lte: z.number().optional(),
    isNull: z.boolean().optional(),
    length: z.number().int().optional(),
    contains: z.string().optional(),
  })
  .refine((c) => Object.keys(c).length > 1, 'a check needs something to compare with');

/** What a step answers: a status, or "refused" when the point is that it is turned down and the code is the app's choice (400, 403, 404 or 409). */
export const Refused = z.literal('refused');
const acceptanceOutcome = { save: Ident.optional(), expect: z.union([z.number().int(), Refused]).optional(), check: z.array(AcceptanceCheck).optional(), note: z.string().optional() };
const AcceptanceDo = ScenarioStepSchema.omit({ each: true, expect: true, save: true, note: true }).extend(acceptanceOutcome);

/**
 * One step of an acceptance case: a scenario step with checks on what it returned; several at the same moment, of which
 * `wins` must succeed; moving the clock; or reading a record or a list.
 */
export const AcceptanceStepSchema = z.union([
  AcceptanceDo,
  z.strictObject({ parallel: z.array(AcceptanceDo.omit({ expect: true, save: true, check: true })).min(2), wins: z.number().int().min(0), note: z.string().optional() }),
  z.strictObject({ clock: z.string().regex(/^([+-]\d+[dhms])+$/, 'an offset from the case\'s current time, such as "+20m" or "+16s"'), note: z.string().optional() }),
  z.strictObject({ read: Pascal, on: z.string(), as: z.string().optional(), ...acceptanceOutcome }),
  z.strictObject({ list: Pascal, query: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(), as: z.string().optional(), ...acceptanceOutcome }),
  /** A capability's own route, relative to the app: `reads/dispatch.quote`, `dispatch/position`. */
  z.strictObject({ get: z.string(), query: z.record(z.string(), z.unknown()).optional(), as: z.string().optional(), ...acceptanceOutcome }),
  z.strictObject({ post: z.string(), with: z.record(z.string(), z.unknown()).optional(), as: z.string().optional(), ...acceptanceOutcome }),
]);
export type AcceptanceStep = z.infer<typeof AcceptanceStepSchema>;

/** Someone a case acts as: a fresh sign-up, a seeded account, or the next seeded account of a role. */
const AcceptanceActor = z.union([
  z.strictObject({ register: z.union([z.literal(true), Ident]), with: z.record(z.string(), z.unknown()).optional() }),
  z.strictObject({ seed: z.string().email() }),
  z.strictObject({ role: Screaming }),
]);

export const AcceptanceFileSchema = z.strictObject({
  $schema: z.string().optional(),
  /** Who every case can act as; a case's own actors are added to these. */
  actors: z.record(Ident, AcceptanceActor).optional(),
  cases: z
    .array(
      z.strictObject({
        id: z.string().regex(/^[A-Z][A-Z0-9]*$/, 'capitals and digits, such as C7'),
        title: z.string().min(1),
        rules: z.array(z.string()).optional(),
        /** The capability gaps this case proves (`D1`, `A4`, `K.richText` …): the capability scoreboard joins on them. */
        gaps: z.array(z.string().regex(/^(?:[A-Z]{1,2}\d{1,2}[a-z]?|[A-Z]\.[A-Za-z]+)$/, 'a gap ID such as D11, A4 or K.richText')).optional(),
        /** Played through the real screens too (the main journeys), not only against the API. */
        browser: z.boolean().optional(),
        actors: z.record(Ident, AcceptanceActor).optional(),
        steps: z.array(AcceptanceStepSchema).min(1),
      }),
    )
    .min(1),
});
export type AcceptanceFile = z.infer<typeof AcceptanceFileSchema>;
