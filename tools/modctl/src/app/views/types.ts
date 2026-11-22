/**
 * App-owned views: a page's (or a surface chrome's) markup as a tree in the manifest. The generator
 * compiles each tree into the app's own TSX (./compile.ts); the kit only supplies behaviour
 * (runtime/web/view-runtime.tsx). Reference: docs/app-spec/FORMAT.md §4.9.
 */
import type { BlockSpec, Predicate } from '../schema';
import type { WidgetEl } from './widgets';

/** Plain HTML elements a view may use, rendered as themselves. */
export const HTML_TAGS = [
  'div', 'section', 'header', 'footer', 'nav', 'main', 'aside', 'article', 'figure', 'figcaption',
  'ul', 'ol', 'li', 'dl', 'dt', 'dd', 'blockquote', 'details', 'summary',
  'table', 'thead', 'tbody', 'tr', 'th', 'td',
  'p', 'span', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'strong', 'em', 'small', 's', 'label', 'time', 'code', 'hr', 'br',
] as const;
export type HtmlTag = (typeof HTML_TAGS)[number];

/** `"signedIn"`, `"signedOut"`, or a predicate over `$paths` (workflow syntax; `$now` allowed). */
export type ViewCond = 'signedIn' | 'signedOut' | Predicate;
export type ViewChild = string | ViewNode;
export interface ClassIf {
  when: ViewCond;
  class: string;
}

export interface ViewBase {
  /** Tailwind classes, written out in full (the generated file is scanned for them). */
  class?: string;
  /** Classes added while a condition holds. */
  classIf?: ClassIf[];
  /** On a block of a public or customer page: it enters as it scrolls into view (`stagger`: its children, one after another). */
  motion?: 'reveal' | 'stagger';
  /** Render only while this holds. */
  when?: ViewCond;
  /** Render only for these roles (a role expression). */
  roles?: string;
  /** A name for the generated component (otherwise the element kind). */
  name?: string;
  /** Shorthand for one text child (a template). */
  text?: string;
  children?: ViewChild[];
  /** V9: values worked out here (the expression language: `{ "add": ["$s.a", 1] }`), read inside as `$<name>` */
  let?: Record<string, unknown>;
}

/** Rows of an entity, read from the staff/member API or (public: true) the anonymous one. */
export interface ViewEntitySource {
  entity: string;
  public?: boolean;
  filter?: { state?: string[]; where?: Record<string, unknown> };
  sort?: string;
  limit?: number;
  /** A window on the entity's `ui.dateField`: from today (or `$query.x`) for `days` days. */
  range?: { from?: string; days: number };
  /** For a `stat`: only rows created in this period. */
  period?: 'today' | '7d' | '30d';
  /** List params from data (`$query.guests`) or literals: declared filters, enum / boolean facets, `q`, `page`, `sort`. */
  query?: Record<string, string | number | boolean>;
}

/** Rows the server works out for this moment (a named read), given what the page knows so far. */
export interface ViewReadSource {
  read: string;
  input?: Record<string, string | number | boolean>;
}

export type ViewSource = ViewEntitySource | ViewReadSource;

/** A page id, or a page with route params (values: literals or `$paths`), query and a return-after-sign-in flag. */
export type ViewTo = string | { page: string; params?: Record<string, string>; query?: Record<string, string>; next?: boolean };

export type RunAction = { procedure: string; record?: string } | { transition: string; record: string };
/** `registration` names one of several sign-ups (the default one otherwise); `query` makes a search form for that page. */
export type FormAction = { auth: 'signIn' | 'register'; registration?: string } | RunAction | { query: string; params?: Record<string, string> };
export type ButtonAction = 'submit' | 'back' | 'signOut' | 'toggleTheme' | RunAction | { signInAs: string } | { fill: string; text: string } | { toggle: string } | { set: Record<string, string | number | boolean | null> };
export type Initial = Record<string, string | number | boolean>;
export interface OnDone {
  to?: ViewTo;
  toast?: string;
}

export interface WizardStep {
  id: string;
  title: string;
  /** Hide the step from a signed-in visitor (e.g. creating the account). */
  skip?: 'signedIn';
  /** V14: the step is taken only while this holds (a branch on earlier answers); otherwise it is passed over. */
  when?: ViewCond;
  /** Runs when the step is submitted, before moving on. */
  run?: FormAction;
  class?: string;
  /** V14: in a wizard that creates or edits a record, the fields this step asks for (drawn by the kit, with Back and Next). */
  fields?: (string | FieldOverride)[];
  children?: ViewChild[];
}

export type InputKind = 'text' | 'email' | 'password' | 'tel' | 'url' | 'textarea' | 'select' | 'checkbox' | 'number' | 'date' | 'datetime';

/** A field of a form that draws its own fields (`fields: [...]`): the input, and what to say differently about it. */
export interface FieldOverride {
  name: string;
  label?: string;
  hint?: string;
  type?: 'text' | 'textarea' | 'select' | 'pills' | 'tel' | 'url';
  placeholder?: string;
  rows?: number;
  autoComplete?: string;
  wide?: boolean;
  /** V15: drawn (and sent) only while this holds, e.g. `{ "$form.kind": "OTHER" }` */
  when?: ViewCond;
  /** V20: required only while this holds */
  requiredWhen?: ViewCond;
  /** V6/P28: a record picker's own condition on the rows it offers (fields and plain values) */
  where?: Record<string, unknown>;
}

export type ViewNode =
  | (ViewBase & { el: HtmlTag; id?: string; label?: string; for?: string })
  | (ViewBase & { el: 'img'; src: string; alt?: string; eager?: boolean; width?: number })
  | (ViewBase & { el: 'a'; to?: ViewTo; href?: string; exact?: boolean; newTab?: boolean; label?: string })
  | (ViewBase & { el: 'icon'; icon: string; label?: string })
  | (ViewBase & {
      el: 'each';
      source: ViewSource | string;
      as: string;
      groupBy?: { day: string };
      tag?: 'div' | 'ul' | 'ol' | 'tbody' | 'section' | 'dl';
      empty?: ViewChild[];
      loading?: ViewChild[];
      live?: number;
      scroll?: 'end';
    })
  | (ViewBase & { el: 'stat'; source: ViewSource | 'notifications'; metric?: string; hideZero?: boolean })
  | (ViewBase & { el: 'button'; action: ButtonAction; pendingText?: string; label?: string; unavailable?: 'hide' | 'disable'; onDone?: OnDone })
  | (ViewBase & {
      el: 'form';
      /** what submitting runs; or, instead, `create` (a new record of an entity) or `edit` (a record, `$page.task`) — V2 */
      action?: FormAction;
      create?: string;
      edit?: string;
      initial?: Initial;
      onDone?: OnDone;
      fields?: (string | FieldOverride)[];
      submit?: string;
      columns?: 1 | 2;
    })
  | (ViewBase & {
      el: 'input';
      name: string;
      part?: 'number' | 'expiry' | 'cvc' | 'name';
      type?: InputKind;
      placeholder?: string;
      autoComplete?: string;
      rows?: number;
      label?: string;
    })
  | (ViewBase & {
      el: 'choice';
      name: string;
      as: string;
      label?: string;
      source?: ViewSource | string;
      multiple?: boolean;
      option: { class?: string; classIf?: ClassIf[]; children: ViewChild[] };
    })
  | (ViewBase & { el: 'error' })
  | (ViewBase & {
      el: 'wizard';
      steps: WizardStep[];
      header?: ViewChild[];
      initial?: Initial;
      onDone?: OnDone;
      /** V14: the wizard makes a new record of this entity (or changes `edit`, a record) when its last step is done */
      create?: string;
      edit?: string;
      /** V14: what was typed is kept in the browser and offered back on return, until the wizard is done */
      draft?: boolean;
      /** V14: the step is in the URL (`?step=details`), so Back in the browser and a shared link land on it */
      param?: string;
    })
  | (ViewBase & {
      el: 'menu';
      kind?: 'dropdown' | 'drawer';
      side?: 'left' | 'right';
      label: string;
      trigger: ViewChild[];
      panel: { class?: string; children: ViewChild[] };
    })
  | (ViewBase & { el: 'block'; block: string | BlockSpec })
  /** a kit element (./widgets.ts): its props are checked by the schema and compiled by the widget's spec */
  | (ViewBase & { el: WidgetEl; variant?: string; parts?: Record<string, string>; [prop: string]: unknown })
  | { el: 'use'; view: string; with?: Record<string, string | number | boolean>; when?: ViewCond; roles?: string };

/** A fragment with params: its children are checked at each use, once the literal params are written in. */
export interface ParamFragment {
  params: Record<string, { default?: string | number | boolean }>;
  children: unknown[];
}

/** A surface's own chrome: its header and footer around every page of the surface. */
export interface ChromeSpec {
  /** the area's shape (chrome-lint.ts FRAMES) */
  frame?: string;
  class?: string;
  main?: string;
  header?: ViewChild[];
  footer?: ViewChild[];
}
