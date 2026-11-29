import type { SiteFormField } from './types';

/** One set of rules for the browser and the server, so the two can't disagree about what's acceptable. */

/** The hidden field only a bot fills in. */
export const HONEYPOT = 'company_website';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NUMBER = /^[+-]?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?$/i;
const DATE = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/;
const MAX_LENGTH = 500;
const MAX_LENGTH_LONG = 5000;

function isChecked(value: unknown): boolean {
  return value === true || value === 'true' || value === 'on' || value === 'yes';
}

function isUnchecked(value: unknown): boolean {
  return value === false || value === 'false' || value === 'off' || value === 'no' || value === '' || value === null || value === undefined;
}

/** The value as text, or null when it isn't something a form field could hold (an object, a list). */
function asText(value: unknown): string | null {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

function isRealDate(text: string): boolean {
  const match = DATE.exec(text);
  if (!match) return false;
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** The sentence a visitor should read about this value, or null when it's fine. */
export function fieldError(field: SiteFormField, value: unknown): string | null {
  // A label may be a whole question, which can't start a sentence: "What are you looking for? is required."
  const name = /[?!.:]$/.test(field.label.trim()) ? 'This field' : field.label;

  if (field.type === 'checkbox') {
    if (isChecked(value)) return null;
    if (!isUnchecked(value)) return 'This box can only be ticked or left empty.';
    return field.required ? 'Tick this box to continue.' : null;
  }

  const text = asText(value);
  if (text === null) return `${name} isn't filled in correctly.`;
  if (!text) return field.required ? `${name} is required.` : null;

  const max = field.type === 'longText' ? MAX_LENGTH_LONG : MAX_LENGTH;
  if (text.length > max) return `${name} can be at most ${max} characters.`;

  switch (field.type) {
    case 'email':
      return EMAIL.test(text) && !/[\r\n]/.test(String(value)) ? null : 'Enter a valid email address, like name@example.com.';
    case 'number':
      if (!NUMBER.test(text)) return `${name} must be a number.`;
      // an enquiry's numbers are counts and amounts: -5 servings is a typo (QA 2026-11-29: a cake order for -5 was sent)
      return Number(text) < 0 ? `${name} can't be below zero.` : null;
    case 'date': {
      if (!isRealDate(text)) return `${name} must be a real date.`;
      // a date asked for in an enquiry is ahead (a booking, an order, a fitting); one about the past says so in its label
      const past = /birth|born|since|last|previous|happened|incident|started|joined/i.test(`${field.label} ${field.key ?? ''}`);
      const today = new Date().toISOString().slice(0, 10);
      return !past && text.slice(0, 10) < today ? `${name} can't be in the past.` : null;
    }
    case 'select':
      return !field.options?.length || field.options.includes(text) ? null : 'Choose one of the options in the list.';
    default:
      return null;
  }
}

/** The value as it is stored and emailed. Only a long text keeps its line breaks. */
export function fieldText(field: SiteFormField, value: unknown): string {
  if (field.type === 'checkbox') return isChecked(value) ? 'Yes' : 'No';
  const text = asText(value) ?? '';
  return field.type === 'longText' ? text : text.replace(/\s*[\r\n]+\s*/g, ' ');
}
