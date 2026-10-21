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

export const zf = {
  string: (o: Opt & { max?: number; min?: number } = {}) => {
    const base = z.string().trim().max(o.max ?? 191);
    return o.optional
      ? z.preprocess(toNull, base.nullable()).optional()
      : base.min(Math.max(o.min ?? 1, 1), 'Required');
  },
  text: (o: Opt & { max?: number } = {}) => {
    const base = z.string().max(o.max ?? 60000);
    return o.optional ? z.preprocess(toNull, base.nullable()).optional() : base.trim().min(1, 'Required');
  },
  int: (o: Opt & { min?: number; max?: number } = {}) => {
    const base = z.number().int('Must be a whole number').min(o.min ?? INT_MIN).max(o.max ?? INT_MAX);
    return o.optional ? z.preprocess(toNum, base.nullable()).optional() : z.preprocess(toNum, base);
  },
  boolean: (o: Opt = {}) => (o.optional ? z.preprocess(toBool, z.boolean()).optional() : z.preprocess(toBool, z.boolean())),
  date: (o: Opt = {}) => {
    const base = z.date({ message: 'Invalid date' }).refine((d) => !Number.isNaN(d.getTime()), 'Invalid date');
    return o.optional ? z.preprocess(toDate, base.nullable()).optional() : z.preprocess(toDate, base);
  },
  enum: <T extends [string, ...string[]]>(values: T, o: Opt = {}) =>
    o.optional ? z.preprocess(toNull, z.enum(values).nullable()).optional() : z.enum(values),
  id: (o: Opt = {}) => (o.optional ? z.preprocess(toNull, z.string().min(1).nullable()).optional() : z.string().min(1, 'Required')),
  card: () =>
    z.object({
      number: z.string().min(12, 'Card number is too short').max(23),
      expMonth: z.preprocess(toNum, z.number().int().min(1).max(12)),
      expYear: z.preprocess(toNum, z.number().int().min(2000).max(2100)),
      cvc: z.string().regex(/^\d{3,4}$/, 'CVC must be 3–4 digits'),
      name: z.string().max(120).optional(),
    }),
};
