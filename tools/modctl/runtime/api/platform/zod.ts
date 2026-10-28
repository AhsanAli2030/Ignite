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
  card: () =>
    z.object({
      number: z.string({ error: 'Add the card number' }).min(12, 'Card number is too short').max(23, 'Card number is too long'),
      expMonth: z.preprocess(toNum, z.number({ error: 'Add the card’s expiry month' }).int().min(1, 'The expiry month is 1 to 12').max(12, 'The expiry month is 1 to 12')),
      expYear: z.preprocess(toNum, z.number({ error: 'Add the card’s expiry year' }).int().min(2000, 'Check the expiry year').max(2100, 'Check the expiry year')),
      cvc: z.string({ error: 'Add the CVC' }).regex(/^\d{3,4}$/, 'CVC must be 3–4 digits'),
      name: z.string().max(120).optional(),
    }),
};
