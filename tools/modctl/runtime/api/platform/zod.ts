/**
 * Field validators used by generated DTO schemas. They normalise what forms
 * actually send: '' for an empty optional input becomes null, numeric strings
 * become numbers, date strings become Dates — so an untouched optional field
 * can never fail a save.
 */
import { z } from 'zod';

const blank = (v: unknown) => v === '' || v === undefined;
const toNull = (v: unknown) => (blank(v) ? null : v);
const toNum = (v: unknown) => (blank(v) || v === null ? null : typeof v === 'string' ? Number(v) : v);
const toBool = (v: unknown) => (v === 'true' ? true : v === 'false' ? false : v);
const toDate = (v: unknown) => (blank(v) || v === null ? null : v instanceof Date ? v : new Date(String(v)));

const INT_MIN = -2147483648;
const INT_MAX = 2147483647;

type Opt = { optional?: boolean };
/**
 * A procedure input's words: with a `label` every check says which field and what it wants ("Nightly price is at
 * least $10.00"), so the person reads a sentence, not a schema; `minText`/`maxText` show a bound (money, say).
 * Without one (entity fields) the messages stay short, for the field's own error slot.
 */
type Say = { label?: string; minText?: string; maxText?: string };
const missing = (input: unknown) => input === undefined || input === null || input === '';

export const zf = {
  /** A field with a default that can't be empty: '' or null from a form leaves it as it is (the default on create). */
  unset: <T extends z.ZodTypeAny>(s: T) => z.preprocess((v) => (v === null || v === '' ? undefined : v), s),
  string: (o: Opt & { max?: number; min?: number } & Say = {}) => {
    const L = o.label;
    const max = o.max ?? 191;
    const base = z.string(L ? { error: (i) => (missing(i.input) ? `${L} is required` : `${L} must be text`) } : undefined).trim().max(max, L ? `${L} can be at most ${max} characters` : undefined);
    const min = Math.max(o.min ?? 1, 1);
    return o.optional
      ? z.preprocess(toNull, base.nullable()).optional()
      : base.min(min, L ? (min > 1 ? `${L} needs at least ${min} characters` : `${L} is required`) : 'Required');
  },
  text: (o: Opt & { max?: number } & Say = {}) => {
    const L = o.label;
    const max = o.max ?? 60000;
    const base = z.string(L ? { error: (i) => (missing(i.input) ? `${L} is required` : `${L} must be text`) } : undefined).max(max, L ? `${L} can be at most ${max} characters` : undefined);
    return o.optional ? z.preprocess(toNull, base.nullable()).optional() : base.trim().min(1, L ? `${L} is required` : 'Required');
  },
  int: (o: Opt & { min?: number; max?: number } & Say = {}) => {
    const L = o.label;
    const base = z
      .number(L ? { error: (i) => (missing(i.input) ? `${L} is required` : `${L} must be a number`) } : undefined)
      .int(L ? `${L} must be a whole number` : 'Must be a whole number')
      .min(o.min ?? INT_MIN, L && o.min !== undefined ? `${L} is at least ${o.minText ?? o.min}` : undefined)
      .max(o.max ?? INT_MAX, L && o.max !== undefined ? `${L} is at most ${o.maxText ?? o.max}` : undefined);
    return o.optional ? z.preprocess(toNum, base.nullable()).optional() : z.preprocess(toNum, base);
  },
  boolean: (o: Opt = {}) => (o.optional ? z.preprocess(toBool, z.boolean()).optional() : z.preprocess(toBool, z.boolean())),
  date: (o: Opt & Say = {}) => {
    const L = o.label;
    const bad = L ? `${L} isn't a date` : 'Invalid date';
    const base = z.date(L ? { error: (i) => (missing(i.input) ? `${L} is required` : bad) } : { message: bad }).refine((d) => !Number.isNaN(d.getTime()), bad);
    return o.optional ? z.preprocess(toDate, base.nullable()).optional() : z.preprocess(toDate, base);
  },
  enum: <T extends [string, ...string[]]>(values: T, o: Opt & Say = {}) => {
    const L = o.label;
    const e = z.enum(values, L ? { error: (i) => (missing(i.input) ? `${L} is required` : `Choose one of the options for ${L}`) } : undefined);
    return o.optional ? z.preprocess(toNull, e.nullable()).optional() : e;
  },
  id: (o: Opt & Say = {}) => {
    const L = o.label;
    const s = z.string(L ? { error: `${L} is required` } : undefined);
    return o.optional ? z.preprocess(toNull, s.min(1).nullable()).optional() : s.min(1, L ? `${L} is required` : 'Required');
  },
  // ── the richer types (D1–D11) ───────────────────────────────────────────────
  /** A number with `scale` places after the point (rounded to them by the server); `percent` is one too. */
  decimal: (o: Opt & { scale?: number; min?: number; max?: number } & Say = {}) => {
    const L = o.label;
    const base = z
      .number(L ? { error: (i) => (missing(i.input) ? `${L} is required` : `${L} must be a number`) } : { error: 'Must be a number' })
      .finite()
      .min(o.min ?? -1e15, L && o.min !== undefined ? `${L} is at least ${o.min}` : undefined)
      .max(o.max ?? 1e15, L && o.max !== undefined ? `${L} is at most ${o.max}` : undefined);
    return o.optional ? z.preprocess(toNum, base.nullable()).optional() : z.preprocess(toNum, base);
  },
  /** Any JSON value (an object, a list …), at most 64 KB. */
  json: (o: Opt = {}) => {
    const base = z.unknown().refine((v) => {
      try {
        return JSON.stringify(v ?? null).length <= 65_536;
      } catch {
        return false;
      }
    }, 'At most 64 KB of data');
    return o.optional ? z.preprocess(toNull, base.nullable()).optional() : base.refine((v) => v !== undefined && v !== null, 'Required');
  },
  /**
   * T3: how something repeats: every `interval` days, weeks (on `byDay` weekdays), months or years; ending on `until`
   * or after `count` times from `start`; never on the `except` days.
   */
  recurrence: (o: Opt = {}) => {
    const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'a day: 2026-03-31');
    const base = z.strictObject({
      freq: z.enum(['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY']),
      interval: z.number().int().min(1).max(365).default(1),
      byDay: z.array(z.enum(['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'])).max(7).optional(),
      start: day.optional(),
      until: day.optional(),
      count: z.number().int().min(1).max(1000).optional(),
      except: z.array(day).max(200).optional(),
    });
    return o.optional ? z.preprocess(toNull, base.nullable()).optional() : base;
  },
  /** A zone on the map: a closed outline of 3 to 500 points, each [latitude, longitude]. */
  area: (o: Opt = {}) => {
    const point = z.tuple([z.number().min(-90).max(90), z.number().min(-180).max(180)]);
    const base = z.array(point).min(3, 'Draw at least three points').max(500, 'At most 500 points');
    return o.optional ? z.preprocess(toNull, base.nullable()).optional() : base;
  },
  /**
   * A form someone built: its questions in order. Each has an id, a label, a kind (text, long text, one choice, several
   * choices, a number, a day, yes/no, a rating), choices for the choice kinds, whether it must be answered, and for a
   * quiz the right answer and its points. At most 200 questions.
   */
  form: (o: Opt = {}) => {
    const q = z.looseObject({
      id: z.string().min(1).max(64),
      label: z.string().trim().min(1).max(500),
      kind: z.enum(['text', 'longText', 'choice', 'choices', 'number', 'date', 'yesNo', 'rating']),
      choices: z.array(z.string().trim().min(1).max(200)).max(50).optional(),
      required: z.boolean().optional(),
      answer: z.union([z.string(), z.array(z.string()), z.number(), z.boolean()]).optional(),
      points: z.number().int().min(0).max(1000).optional(),
      help: z.string().max(500).optional(),
    });
    const base = z.strictObject({ questions: z.array(q).max(200), title: z.string().max(200).optional() });
    return o.optional ? z.preprocess(toNull, base.nullable()).optional() : base;
  },
  /** A postal address: its lines, as the country writes them. */
  address: (o: Opt = {}) => {
    const line = z.string().trim().max(191).optional().nullable();
    const base = z.strictObject({ line1: line, line2: line, city: line, region: line, postcode: z.string().trim().max(32).optional().nullable(), country: z.string().trim().max(64).optional().nullable() });
    return o.optional ? z.preprocess(toNull, base.nullable()).optional() : base.refine((a) => !!(a.line1 || a.city), 'Add the address');
  },
  /** A list of values (labels, weekdays, photos): never null, at most `max` items. */
  list: <T extends z.ZodType>(item: T, o: Opt & { max?: number; min?: number } = {}) => {
    const max = o.max ?? 200;
    const base = z.array(item).max(max, `At most ${max}`).min(o.min ?? 0, o.min ? `Pick at least ${o.min}` : undefined);
    return z.preprocess((v) => (v === null || v === '' ? [] : v), o.optional ? base.optional() : base);
  },
  /** A file field's value: the id an upload gave back (or the file as it was read), or null to clear it. */
  file: (o: Opt = {}) => {
    const base = z.union([z.string().min(1), z.looseObject({ id: z.string().min(1).optional(), url: z.string().max(2048).optional(), name: z.string().max(255).optional(), mime: z.string().max(127).optional() })]);
    return o.optional ? z.preprocess(toNull, base.nullable()).optional() : base;
  },
  /** A point on the map. */
  geo: (o: Opt = {}) => {
    const base = z.strictObject({ lat: z.preprocess(toNum, z.number().min(-90, 'Latitude is -90 to 90').max(90, 'Latitude is -90 to 90')), lng: z.preprocess(toNum, z.number().min(-180, 'Longitude is -180 to 180').max(180, 'Longitude is -180 to 180')) });
    return o.optional ? z.preprocess(toNull, base.nullable()).optional() : base;
  },
  /** Ids of rows (a many-to-many list). */
  ids: (o: Opt & { max?: number } = {}) => {
    const base = z.array(z.string().min(1)).max(o.max ?? 200, `At most ${o.max ?? 200}`);
    return z.preprocess((v) => (v === null || v === '' ? [] : v), o.optional ? base.optional() : base);
  },
  email: (o: Opt & Say = {}) => {
    const base = z.string().trim().toLowerCase().max(191).email(o.label ? `${o.label} isn't an email address` : 'Enter a valid email');
    return o.optional ? z.preprocess(toNull, base.nullable()).optional() : base;
  },
  url: (o: Opt & Say = {}) => {
    const base = z.string().trim().max(2048).refine((v) => /^https?:\/\/[^\s]+$/i.test(v), o.label ? `${o.label} must be a web address (https://…)` : 'Enter a web address (https://…)');
    return o.optional ? z.preprocess(toNull, base.nullable()).optional() : base;
  },
  /** A phone number, kept as +<country><number> (E.164). */
  phone: (o: Opt & Say = {}) => {
    const base = z
      .string()
      .trim()
      .transform((v) => (v.startsWith('+') ? '+' : '') + v.replace(/\D/g, ''))
      .refine((v) => /^\+?\d{6,15}$/.test(v), o.label ? `${o.label} isn't a phone number` : 'Enter a phone number');
    return o.optional ? z.preprocess(toNull, base.nullable()).optional() : base;
  },
  color: (o: Opt = {}) => {
    const base = z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, 'A colour is #rrggbb').transform((v) => v.toLowerCase());
    return o.optional ? z.preprocess(toNull, base.nullable()).optional() : base;
  },
  /** A slug: made from its source by the server when not sent. */
  slug: () => z.preprocess(toNull, z.string().trim().toLowerCase().max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Lowercase letters, digits and dashes').nullable()).optional(),
  /** A code the server generates when not sent. */
  code: (o: { length?: number } = {}) => z.preprocess(toNull, z.string().trim().toUpperCase().min(4).max(o.length ? Math.max(o.length, 4) : 32).nullable()).optional(),
  /** A time of day, HH:MM. */
  time: (o: Opt & Say = {}) => {
    const base = z.string().trim().regex(/^([01]\d|2[0-3]):[0-5]\d$/, o.label ? `${o.label} is a time (HH:MM)` : 'A time is HH:MM');
    return o.optional ? z.preprocess(toNull, base.nullable()).optional() : base;
  },
  /** A secret (a PIN, a door code): hashed by the server, never read back. */
  secret: (o: Opt & { min?: number } = {}) => {
    const base = z.string().min(o.min ?? 4, `At least ${o.min ?? 4} characters`).max(72);
    return o.optional ? z.preprocess(toNull, base.nullable()).optional() : base;
  },
  card: () =>
    z.object({
      number: z.string({ error: 'Add the card number' }).min(12, 'Card number is too short').max(23, 'Card number is too long'),
      expMonth: z.preprocess(toNum, z.number({ error: 'Add the card’s expiry month' }).int().min(1, 'The expiry month is 1 to 12').max(12, 'The expiry month is 1 to 12')),
      expYear: z.preprocess(toNum, z.number({ error: 'Add the card’s expiry year' }).int().min(2000, 'Check the expiry year').max(2100, 'Check the expiry year')),
      cvc: z.string({ error: 'Add the CVC' }).regex(/^\d{3,4}$/, 'CVC must be 3–4 digits'),
      name: z.string().max(120).optional(),
    }),
};
