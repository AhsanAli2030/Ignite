/**
 * The vocabulary every widget spec is written in: prop kinds, the WidgetSpec shape, and the helpers that build props.
 * widgets.ts holds the core table; widgets-<family>.ts files add families of elements; all of them use this file.
 * Like widgets.ts it holds no zod and no compiler code.
 */
/** How a prop is written in the manifest and compiled. */
export type PropKind =
  /** a literal: one of `values`, or of `type` */
  | { k: 'lit'; type: 'string' | 'number' | 'boolean' | 'strings' | 'numbers'; values?: readonly string[] }
  /** a template string ("{$x.title}"), shown as text */
  | { k: 'text' }
  /** a value: a $path, a template, or a literal */
  | { k: 'value'; ty?: 'number' | 'date' | 'datetime' | 'string' | 'boolean' | 'row' | 'list' | 'any' }
  /** the name of one of the enclosing form's inputs */
  | { k: 'input'; kinds?: readonly string[] }
  /** an entity data source (like an each's) */
  | { k: 'source' }
  /** a page link */
  | { k: 'to' }
  /** an action: a procedure or a transition */
  | { k: 'run' }
  /** child nodes, the app's own markup */
  | { k: 'slot' }
  /** per row of the widget's data (`as` names the row): a template, a value, a link */
  | { k: 'rowText' }
  | { k: 'rowValue' }
  | { k: 'rowTo' }
  /** a list of objects, each with these props */
  | { k: 'items'; of: Record<string, Prop>; min?: number }
  /** one object with these props */
  | { k: 'object'; of: Record<string, Prop> }
  /** a map of names to literal strings (e.g. role → value) */
  | { k: 'record' }
  /** rows of words, each a map of column name to text */
  | { k: 'table' }
  /** a lucide icon name ("Wifi"), compiled to that icon's component */
  | { k: 'icon' }
  /** a role expression ("HOST", "@STAFF"), compiled to the roles it means */
  | { k: 'roles' }
  /**
   * the name of a field of the element's rows (`of`: the prop holding the `source`, default "source") or of its record
   * (`of: "record"`): checked to exist and to be one of `types` (storage types) or `kinds`; compiled to the name
   */
  | { k: 'field'; of?: string; types?: readonly string[]; kinds?: readonly string[] };

export interface Prop {
  kind: PropKind;
  required?: boolean;
  doc: string;
}

export interface WidgetSpec {
  /** runtime/web/el-<module>.tsx, exporting `component` */
  module: string;
  /** its parts' `data-el`, when it isn't the element's own name */
  dataEl?: string;
  component: string;
  /** one line for the catalog */
  summary: string;
  /** the simple tier and the professional tier, as manifest JSON (docs and tests) */
  simple: Record<string, unknown>;
  pro: Record<string, unknown>;
  /** sits inside a form or wizard (its inputs are form inputs) */
  form?: 'required' | 'optional';
  props: Record<string, Prop>;
  /** data-part names, for `parts` and design.css */
  parts: readonly string[];
  /** variants (`variant`), the first being the default */
  variants: readonly string[];
  /**
   * Old `variant` values that meant something other than a look (the calendar's `popover` was where it opens), kept working:
   * each is rewritten to the settings it meant, and the element takes its default look.
   */
  aliases?: Record<string, Record<string, unknown>>;
  aria: string;
  keyboard: readonly string[];
  /** apps it fits beyond HAVEN */
  fits: string;
  /**
   * It shows or changes one field of a record (`record` + `field`): the field must be one of these. The compiler checks
   * it, passes the field's `entity` and `info` (name, label, type, kind) to the element, and, when `edits`, refuses an
   * entity nobody may update unless the use sets `readOnly`.
   */
  binds?: { types?: readonly string[]; kinds?: readonly string[]; lists?: readonly string[]; what: string; edits?: boolean };
  /** it may sit inside a line of text, or inside a link or button (a small display) */
  inline?: boolean;
  /** only on public pages (marketing sections) */
  publicOnly?: boolean;
}

export const lit = (type: 'string' | 'number' | 'boolean' | 'strings' | 'numbers', doc: string, values?: readonly string[], required = false): Prop => ({ kind: { k: 'lit', type, values }, doc, required });
export const text = (doc: string, required = false): Prop => ({ kind: { k: 'text' }, doc, required });
export const value = (ty: NonNullable<Extract<PropKind, { k: 'value' }>['ty']>, doc: string, required = false): Prop => ({ kind: { k: 'value', ty }, doc, required });
export const input = (doc: string, kinds?: readonly string[], required = false): Prop => ({ kind: { k: 'input', kinds }, doc, required });
export const source = (doc: string, required = false): Prop => ({ kind: { k: 'source' }, doc, required });
export const to = (doc: string, required = false): Prop => ({ kind: { k: 'to' }, doc, required });
export const run = (doc: string, required = false): Prop => ({ kind: { k: 'run' }, doc, required });
export const slot = (doc: string, required = false): Prop => ({ kind: { k: 'slot' }, doc, required });
export const rowText = (doc: string, required = false): Prop => ({ kind: { k: 'rowText' }, doc, required });
export const rowValue = (doc: string, required = false): Prop => ({ kind: { k: 'rowValue' }, doc, required });
export const rowTo = (doc: string): Prop => ({ kind: { k: 'rowTo' }, doc });
export const items = (of: Record<string, Prop>, doc: string, required = false, min?: number): Prop => ({ kind: { k: 'items', of, min }, doc, required });
export const object = (of: Record<string, Prop>, doc: string, required = false): Prop => ({ kind: { k: 'object', of }, doc, required });

export const SIZES = ['sm', 'md', 'lg'] as const;
export const CHART_TYPES = ['bars', 'stackedBars', 'line', 'area', 'donut', 'progressRing', 'gauge', 'radar', 'calendarHeatmap', 'treemap', 'sankey', 'funnel', 'waterfall', 'slope', 'milestoneTrack', 'starRatings'] as const;
export const PAINTS = ['none', 'current', 'foreground', 'muted', 'background', 'surface', 'card', 'border', 'primary', 'primary-foreground', 'mark'] as const;
export const TONES = ['auto', 'primary', 'success', 'warning', 'danger', 'neutral'] as const;
export const ICON = (doc = 'a lucide icon name, e.g. "Wifi"'): Prop => ({ kind: { k: 'icon' }, doc });
export const ROLES = (doc = 'only for these roles, e.g. "HOST" or "@STAFF"'): Prop => ({ kind: { k: 'roles' }, doc });
export const SIGNED = lit('string', 'only when signed in, or only when signed out', ['signedIn', 'signedOut']);
export const AS = lit('string', 'the name of one row in the row templates (default "p"), e.g. "{$p.title}"');

export const BLOCK_PARTS = ['root', 'outer', 'inner', 'heading', 'eyebrow', 'body', 'item', 'title', 'text', 'figure'] as const;
/** What every section takes: its words, the band it sits in and how it moves. */
export const SECTION = {
  tone: lit('string', 'its colours (default canvas)', ['canvas', 'surface', 'ink', 'accent']),
  level: lit('string', 'h1 on the page\'s first section (default h2)', ['h1', 'h2']),
  eyebrow: text('a small label over the heading'),
  heading: text('the heading'),
  body: text('a line or two under the heading'),
  note: text('a closing line after the content'),
  cta: object({ label: text('the button\'s words', true), to: to('the page it opens', true) }, 'one button'),
  head: lit('string', 'where the heading sits', ['top', 'side', 'center', 'none']),
  size: lit('string', 'how large the heading is', ['lede', 'title', 'display']),
  width: lit('string', 'how far it runs', ['narrow', 'default', 'wide']),
  pad: lit('string', 'space above and below', ['sm', 'md', 'lg']),
  frame: lit('string', 'a band across the page, or a panel laid on it', ['band', 'panel']),
  lines: lit('boolean', 'thin lines between things'),
  labels: lit('string', 'how small labels are set', ['none', 'sentence-case', 'pills', 'uppercase-tracked']),
  motion: lit('strings', 'how it moves: reveal, stagger, count-up, tilt, magnetic, image-reveal'),
} as const;
export const ITEMS_OF = (doc: string, shape: Record<string, Prop>) => items(shape, doc);
export const BOUND = (shape: Record<string, Prop>) => ({
  source: source('or the records to draw them from'),
  as: AS,
  item: object(shape, 'with a `source`: what each record shows ($p is the row)'),
});
export const textItem: Record<string, Prop> = { title: text('its name', true), text: text('a line about it') };
export const rowItem: Record<string, Prop> = { title: rowText('its name', true), text: rowText('a line about it') };

/** the name of a field of the element's rows (or of its record, `of: "record"`) */
export const field = (doc: string, opts: { of?: string; types?: readonly string[]; kinds?: readonly string[]; required?: boolean } = {}): Prop => ({
  kind: { k: 'field', of: opts.of, types: opts.types, kinds: opts.kinds },
  doc,
  required: opts.required,
});
