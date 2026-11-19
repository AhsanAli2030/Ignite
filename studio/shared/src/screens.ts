/**
 * The screens plan: every page of an app and how people get around it, decided in the Spec stage by the
 * screens agent and approved with the spec (specs/<slug>/screens.json), so a build only writes the pages.
 * Its shell is in the manifest's own shape (FORMAT.md §4.1–4.6): the build copies it as it is.
 */

/** What a page is for: the screens agent's word for it, and what the quality bar counts. */
export const PAGE_KINDS = ['home', 'list', 'record', 'dashboard', 'form', 'auth', 'content', 'inbox', 'messages', 'settings'] as const;
export type PageKind = (typeof PAGE_KINDS)[number];

/** A planned page: where it lives and what it is for, in one line. */
export type ScreenPage = {
  id: string;
  surface: string;
  path: string;
  title: string;
  roles?: string;
  kind: PageKind;
  /** The record a list or record page is about. */
  entity?: string;
  about: string;
  /** One short line a person reads under the page's title, in the business's own words. */
  lead?: string;
  /** What a list says when it has nothing, and what to do next. */
  empty?: string;
  /** Not a plain list, record or form (a desk with several jobs, a board, a step-by-step flow): a writer designs it. */
  custom?: boolean;
  /** The Brief's UI components this page holds (catalogue ids: "signaturePad", "seatPicker" …): its writer places them. */
  components?: string[];
  /** The page's site map, by its mapper: each section in order — what it is for, the record and fields it shows, the moves and actions it offers, the pages it leads to. */
  map?: { sections: PageMapSection[] };
};

export type PageMapSection = {
  id: string;
  title: string;
  intent: string;
  shows?: { entity: string; fields: string[]; filter?: string };
  actions?: string[];
  links?: string[];
};

export type ScreensPlan = {
  pages: ScreenPage[];
  /** Areas of the app (FORMAT §4.1), without `chrome`: the build designs each area's header and footer. */
  surfaces: Record<string, { layout: string; access: string; basePath: string; home: string; menu?: string; canvas?: string }>;
  // the rest is copied into the manifest as it is: the generator's own schema checks it
  navbar: Record<string, unknown>;
  footer?: Record<string, unknown>;
  menus: Record<string, { label: string; roles?: string; items: { label: string; page?: string; href?: string; icon?: string; roles?: string; badge?: unknown }[] }[]>;
  labels?: Record<string, unknown>;
  /** The sign-in page lists no demo accounts: Studio shows the seeded logins itself. */
  auth: { signInPage: string; registerPage?: string; landing: Record<string, string> };
  /** The entities' presentation and access keys (`ui`, `api`, `publicWhere`, `detail`), by model. */
  entities?: Record<string, Record<string, unknown>>;
};

/** A build page's progress, as its card on the Build page shows it. */
export type PageState = 'planned' | 'writing' | 'checking' | 'fixing' | 'ready' | 'failed';
