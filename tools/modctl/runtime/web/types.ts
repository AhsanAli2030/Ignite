/**
 * appkit — the app runtime for generated web apps. Generated code is a typed
 * `AppSpec` (src/app-gen/spec.ts) plus one-line route files; everything a user
 * sees is rendered by the reviewed components in this folder.
 */

import type { TextKey, TextValue } from './text-defaults';

/** A sign-up form's fields (the registration capability). */
export interface SpecRegistration {
  name: string;
  minPassword: number;
  fields: { name: string; label: string; type: FieldType; required: boolean; max?: number }[];
}

export type Tone = 'neutral' | 'muted' | 'primary' | 'info' | 'success' | 'warning' | 'danger';
export type FieldType = 'string' | 'text' | 'int' | 'money' | 'boolean' | 'date' | 'datetime' | 'enum' | 'relation' | 'decimal' | 'json' | 'list' | 'file' | 'geo' | 'secret';
/** What a value means on top of how it is stored (D6–D10): shown and edited accordingly. */
export type FieldKind = 'email' | 'url' | 'phone' | 'color' | 'slug' | 'code' | 'time' | 'duration' | 'percent' | 'markdown' | 'richtext' | 'address' | 'image' | 'signature' | 'recurrence' | 'video' | 'audio' | 'pdf' | 'source' | 'area' | 'form';

export interface FieldSpec {
  name: string;
  label: string;
  type: FieldType;
  optional: boolean;
  /** the field can't be emptied (it may still be left out on create, when it has a default) */
  notNull?: boolean;
  values?: string[];
  target?: string;
  fk?: string;
  system?: boolean;
  /** what the value means (an email, a percent, an image …) */
  kind?: FieldKind;
  /** a list: what each item is */
  of?: 'string' | 'int' | 'enum' | 'file';
  /** a many-to-many relation: a list of rows */
  many?: boolean;
  /** a decimal: places after the point */
  scale?: number;
}

export interface EntitySpec {
  name: string;
  label: string;
  plural: string;
  path: string;
  labelFields: string[];
  fields: Record<string, FieldSpec>;
  list: string[];
  form: string[];
  search: boolean;
  dateField?: string;
  workflow?: string;
  /** its changes are logged, so the activity log can read them */
  auditLog?: boolean;
  access: Record<'list' | 'detail' | 'create' | 'update' | 'delete', string[]>;
  /** Scoped role → the relation that is always the caller's own principal (never asked for). */
  owner: Record<string, string>;
  publicKey?: string;
  sortable: string[];
  facets: { enums: string[]; booleans: string[]; fks: string[] };
  /** The field that keeps a hand-made order (`ui.rank`). */
  rank?: string;
  /** Files on a record: the kinds, size and number the API takes. */
  attachments?: { accept: string[]; maxMb: number; max: number };
  /** L9: an edit sends the `updatedAt` it read */
  version?: boolean;
  /** P5: deletes go to a trash (restorable) */
  trash?: boolean;
  /** P6: records have comments */
  comments?: boolean;
  /** A5: records can be shared with people and/or by link */
  share?: { people: boolean; link: boolean };
  /** P14: records can be imported from spreadsheets (matched by `key`) */
  import?: { key: string | null };
}

export type InputType = 'string' | 'text' | 'int' | 'money' | 'boolean' | 'date' | 'datetime' | 'enum' | 'ref' | 'lines' | 'card';

export interface InputSpec {
  name: string;
  label: string;
  type: InputType;
  required: boolean;
  min?: number;
  max?: number;
  values?: string[];
  valueLabels?: Record<string, string>;
  default?: unknown;
  entity?: string;
  lines?: { include: string; display: string[]; maxQty: unknown; minQty: number; min: number; max: number };
}

export interface TransitionSpec {
  action: string;
  label: string;
  from: string[];
  to: string;
  roles: string[];
  http: boolean;
  note: 'none' | 'optional' | 'required';
  noteLabel?: string;
  noteMessage?: string;
  input: InputSpec[];
  confirm?: string;
  successToast?: string;
  danger?: boolean;
  /** The manifest's messages for the transition's conditions. */
  rules?: string[];
  requireFields?: string[];
  effects?: EffectSpec[];
  /** Fires by itself after this long ("7d", or a setting's name). */
  timeout?: string;
}

/** One thing a transition does, as data (the kit phrases it with the diagram.effect.* texts). */
export type EffectSpec =
  | { kind: 'set'; fields: string[] }
  | { kind: 'create' | 'update'; entity: string }
  | { kind: 'adjust'; entity: string; field: string }
  | { kind: 'aggregate'; entity: string; fields: string[] }
  | { kind: 'transition'; entity: string; action: string }
  | { kind: 'notify'; title: string }
  | { kind: string; [k: string]: unknown };

export interface WorkflowSpec {
  name: string;
  label: string;
  entity: string;
  /** D15: the enum field a second machine moves (the main machine moves `state`) */
  field?: string;
  initial: string;
  states: string[];
  final: string[];
  transitions: TransitionSpec[];
}

export interface ProcedureSpec {
  name: string;
  kebab: string;
  label: string;
  entity?: string;
  roles: string[];
  when?: string[];
  input: InputSpec[];
  confirm?: string;
  successToast?: string;
  danger?: boolean;
}

export interface PageLink {
  page: string;
  param?: Record<string, string>;
}

/** A block exactly as authored in the manifest (validated by the generator). */
export interface BlockSpec {
  type: string;
  title?: string;
  description?: string;
  span?: number;
  roles?: string[];
  /** Where the block's `columns`, `facets`, `tabs` and `fields` lists live in the manifest, when not in the page's own entry (`blocks/<name>`, a named block). */
  lists?: string;
  [k: string]: any;
}

export interface LoadSpec {
  entity?: string;
  source?: 'api' | 'public';
  by?: Record<string, string>;
  principal?: string;
  /** With `principal`: load the full record (relations, includes), not just the profile row. */
  detail?: boolean;
  /** Fetch it again every N seconds while the tab is visible: for a record someone else is changing. */
  live?: number;
}

export type PageLayout = 'default' | 'wide' | 'narrow' | 'full' | 'auth';

export interface ActionLink {
  label: string;
  page: string;
  query?: Record<string, string>;
  icon?: string;
  variant?: 'primary' | 'outline' | 'ghost';
}

export interface PageHeaderSpec {
  eyebrow?: string;
  subtitle?: string;
  icon?: string;
  actions?: ActionLink[];
  breadcrumbs?: boolean;
  hidden?: boolean;
}

export interface AuthAsideSpec {
  style?: 'panel' | 'cover';
  side?: 'left' | 'right';
  image: string;
  heading: string;
  text?: string;
  highlights?: { icon: string; title: string; text?: string }[];
  quote?: { text: string; author: string; role?: string; rating?: number };
}

export interface PageSpec {
  id: string;
  surface: string;
  path: string;
  title: string;
  layout: PageLayout;
  header?: PageHeaderSpec;
  aside?: AuthAsideSpec;
  roles?: string[];
  load: Record<string, LoadSpec>;
  /** V1: what the page remembers while open, and each value's start */
  state?: Record<string, string | number | boolean | null>;
  blocks: BlockSpec[];
  /** The page is the app's own generated view (web/src/app-gen/views/pages); `blocks` are the kit blocks it embeds. */
  view?: boolean;
}

export interface FlowStepSpec {
  id: string;
  title: string;
  kind: 'choose' | 'review' | 'pay';
  [k: string]: any;
}

export interface FlowSpec {
  id: string;
  surface: string;
  path: string;
  title: string;
  roles: string[];
  header?: PageHeaderSpec;
  checkout: string;
  steps: FlowStepSpec[];
  onSuccess: { redirect: PageLink; toast?: string };
}

export interface NavLink {
  label: string;
  page: string;
  query?: Record<string, string>;
  icon?: string;
}

export interface MenuItem {
  label: string;
  page?: string;
  href?: string;
  icon?: string;
  roles?: string[];
  /** a count beside it: rows of an entity in some states, or "unread" notifications */
  badge?: { entity: string; states: string[] } | 'unread' | 'chat';
}

export interface MenuSection {
  label: string;
  roles?: string[];
  items: MenuItem[];
}

export interface SurfaceSpec {
  id: string;
  layout: 'storefront' | 'account' | 'console';
  access: 'public' | string[];
  basePath: string;
  home: string;
  menu?: string;
  canvas: 'plain' | 'tinted';
}

export interface StateLabel {
  text: string;
  tone: Tone;
  customerText?: string;
  icon?: string;
}

export interface Perk {
  icon: string;
  title: string;
  text?: string;
}

/**
 * The manifest's design: layout choices the kit reads. The visual tokens (palette, fonts, corners,
 * shadows, type scale) are compiled into web/src/app-gen/design.css and need no code here.
 */
export interface DesignSpec {
  palette: boolean;
  labels: 'normal' | 'upper';
  header: { layout: 'classic' | 'centered'; logo: 'mark' | 'wordmark' };
  footer: { tone: 'light' | 'dark' };
  productCard: { style: 'standard' | 'minimal'; image: 'square' | 'portrait' };
  sections: { align: 'left' | 'center' };
  console: { nav: 'sidebar' | 'topbar'; sidebar: 'light' | 'dark' };
  account: { nav: 'sidebar' | 'tabs' };
  /** The app's own habits for the parts every app has (manifest `design.house`); unset: the kit's own. */
  house?: {
    tabMore?: 'more' | 'menu' | 'scroll' | 'account';
    brandMark?: 'tile' | 'circle' | 'outline' | 'bare' | 'none';
    formActions?: 'end' | 'start' | 'full' | 'split' | 'bar';
    back?: 'link' | 'crumb' | 'button' | 'chip';
    smallPrint?: 'standard' | 'plain' | 'bare' | 'split';
  };
}

export interface AppSpec {
  app: { name: string; title: string; description?: string; currency: string; locale: string; timezone?: string; center?: [number, number] };
  brand: { name: string; tagline?: string; logoUrl?: string; logoIcon?: string };
  theme: { preset: string; font: string; mode?: 'light' | 'dark' | 'system'; radius?: 'sm' | 'md' | 'lg' | 'xl' };
  /** The manifest's `frontend.text` overrides (validated); the kit merges them over ./text-defaults.ts. */
  text: Partial<Record<TextKey, TextValue>>;
  design: DesignSpec;
  auth: {
    signInPage: string;
    registerPage?: string;
    landing: { roles: string[]; page: string }[];
    demoAccounts: { label: string; email: string; password: string; icon?: string; description?: string }[];
    /** No sign-in: the app opens signed in as the one person of this role (frontend.auth.auto). */
    auto?: string;
  };
  roles: { name: string; label: string; staff: boolean; workspace?: boolean }[];
  /** a record's own page by entity (its path, with `[id]`): where search results and record links go */
  recordPages?: Record<string, string>;
  surfaces: Record<string, SurfaceSpec>;
  navbar: {
    links: NavLink[];
    announcement?: { text: string; icon?: string; link?: ActionLink };
    categories?: { entity: string; title: string; link: PageLink; sort?: string; label?: string; image?: string };
    search?: { page: string; param: string; placeholder?: string };
    cart?: { page: string };
    notifications?: { roles: string[]; page: string };
    account: { signedOut: NavLink[]; byRole: { roles: string[]; links: NavLink[] }[] };
  };
  footer?: {
    note?: string;
    about?: string;
    columns?: { title: string; links: NavLink[] }[];
    social: { network: 'instagram' | 'facebook' | 'x' | 'youtube' | 'linkedin'; href: string }[];
    payments: ('visa' | 'mastercard' | 'amex' | 'paypal' | 'applepay' | 'googlepay')[];
    trust: Perk[];
  };
  menus: Record<string, MenuSection[]>;
  pages: Record<string, PageSpec>;
  flows: Record<string, FlowSpec>;
  entities: Record<string, EntitySpec>;
  /** entity → detail.include key → child entity */
  includes: Record<string, Record<string, string>>;
  workflows: Record<string, WorkflowSpec>;
  procedures: Record<string, ProcedureSpec>;
  /** Chat (`backend.chat`), when the app has it. */
  chat?: { groups: string[]; calls: { video: boolean; screen: boolean } | null; files: { accept: string[]; maxMb: number }; records: string[] };
  /** Date-range bookings: the resource entity (a home, a room) whose nights are booked. */
  stay?: { entity: string };
  checkout?: {
    name: string;
    methods: Record<string, { label: string }>;
    order: { entity: string; number: string };
    payment: { entity: string; amount: string };
    shipping: { entity: string; price: string; freeOver?: string };
  };
  /** U1–U9, A9: the account lifecycle (`backend.auth`) */
  account?: {
    reset: boolean;
    magicLink: boolean;
    twoFactor: { offered: boolean; require: string[] };
    deleteAccount: boolean;
    admin: string[];
    invite: { by: string[]; roles: string[] };
    verify: string[];
  };
  /** V16: the automatic back office at /console: who uses it, and whether they work in a workspace there */
  console?: { roles: string[]; workspace: boolean };
  /** A1: workspaces (`backend.tenancy`) */
  tenancy?: {
    entity: string;
    roles: { name: string; label: string; description?: string }[];
    manage: string[];
    signUp: boolean;
    customRoles: boolean;
    plans: string[];
    /** the page with the workspace's members (where the switcher's "settings" goes) */
    settingsPage?: string;
  };
  registration?: SpecRegistration;
  /** Present when the app has several sign-ups: each one, `route` being its `account/register/<route>` segment. */
  registrations?: (SpecRegistration & { route: string })[];
  labels: {
    entities: Record<string, { name: string; plural: string; icon?: string }>;
    states: Record<string, Record<string, StateLabel>>;
    enums: Record<string, Record<string, { text?: string; tone?: Tone; icon?: string }>>;
    bands: Record<string, { lt?: number; text: string; tone: Tone }[]>;
    formats: Record<string, { rating?: { scale: number }; image?: { size?: 'xs' | 'sm' | 'md' | 'lg'; shape?: 'square' | 'circle' }; avatar?: boolean }>;
  };
  erd: {
    module: string;
    tables: { id: string; name: string; columns: { name: string; type: string; isPrimaryKey?: boolean; isForeignKey?: boolean; isUnique?: boolean; nullable?: boolean }[]; expose?: 'none' | 'readonly' | 'crud' }[];
    relations: { id: string; fromTable: string; toTable: string; fromColumns: string[]; toColumns: string[]; onDelete?: string; optional?: boolean; oneToOne?: boolean }[];
  };
}

/** What every block receives besides its own spec. */
export interface PageCtx {
  pageId: string;
  surface: string;
  params: Record<string, string>;
  query: Record<string, string>;
  records: Record<string, any>;
  roles: string[];
  audience: 'staff' | 'customer';
  /** Where this page block's `columns`, `facets`, `tabs` and `fields` lists live in the manifest (`pages/<id>/content/<i>`, or `blocks/<name>` for a named block): their marks extend it. Not set on a view page. */
  lists?: string;
}
